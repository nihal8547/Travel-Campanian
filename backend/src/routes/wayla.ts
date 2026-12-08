// Wayla chat + voice. Gemini drafts with our tools (+ Google Search grounding when the key allows); our code builds the cards.
import type { FastifyInstance } from 'fastify';
import { sql } from '../db.ts';
import { CONFIG } from '../env.ts';
import { HttpError, isUuid, rateLimit, requireUser, str } from '../http.ts';
import { callsOf, generate, textOf, transcribe, type Content, type Grounding } from '../providers/gemini.ts';
import { DECLS, runTool, type ToolCtx } from '../wayla/tools.ts';
import { systemPrompt } from '../wayla/prompt.ts';
import { splitSuggestions } from '../wayla/suggestions.ts';
import { inQatar } from '../planner/geo.ts';

const MAX_ROUNDS = 6;
const TOOLS = DECLS.filter((d) => d.name !== 'web_search' || !!process.env.TAVILY_API_KEY);

/** Guests (no email yet) get a few free questions, then must sign in. Checked here, not only in the app. */
async function guestQuestionsLeft(userId: string): Promise<number | null> {
  const [u] = await sql`select is_anonymous from users where id = ${userId}`;
  if (!u?.is_anonymous) return null;
  const [c] = await sql`select count(*)::int as n from chat_messages where user_id = ${userId} and role = 'user'`;
  return Math.max(0, CONFIG.guestFreeChats() - (c?.n ?? 0));
}

async function consentedProfile(userId: string) {
  const [p] = await sql`select p.locale, p.user_type, p.interests, p.budget_level, p.has_kids, p.transport_pref, p.ai_consent_at, a.name_en as area
    from profiles p left join areas a on a.id = p.home_area_id where p.id = ${userId}`;
  // Play User Data policy (July 2026): explicit consent before user content goes to a third-party AI model
  if (!p?.ai_consent_at) throw new HttpError(403, 'ai_consent_required');
  return p;
}

export async function waylaRoutes(app: FastifyInstance) {
  app.post('/chat', async (req) => {
    const user = await requireUser(req);
    const body = (req.body ?? {}) as { sessionId?: string; message?: string; location?: { lat: number; lng: number }; locale?: string };
    const message = str(body.message).trim().slice(0, 2000);
    if (!message) throw new HttpError(400, 'empty_message');
    const guestLeft = await guestQuestionsLeft(user.id);
    if (guestLeft === 0) throw new HttpError(403, 'login_required', 'Sign in to keep chatting with Wayla');
    await rateLimit(user.id, 'chat', 3600, CONFIG.maxChatPerUserPerHour());
    const profile = await consentedProfile(user.id);

    let sessionId = isUuid(body.sessionId) ? body.sessionId : undefined;
    if (sessionId) { const [s] = await sql`select id from chat_sessions where id = ${sessionId} and user_id = ${user.id}`; if (!s) sessionId = undefined; }
    if (!sessionId) sessionId = (await sql`insert into chat_sessions (user_id) values (${user.id}) returning id`)[0].id as string;

    const history = await sql`select role, text from chat_messages where session_id = ${sessionId} order by created_at desc limit ${Number(process.env.CHAT_HISTORY_MESSAGES || 8)}`;
    const contents: Content[] = [...history].reverse().map((m) => ({ role: m.role === 'user' ? 'user' : 'model', parts: [{ text: (m.text as string).slice(0, 600) }] }));
    contents.push({ role: 'user', parts: [{ text: message }] });

    const loc = body.location;
    const location = loc && typeof loc.lat === 'number' && typeof loc.lng === 'number' && inQatar(loc) ? { lat: loc.lat, lng: loc.lng } : undefined;
    const locale = str(body.locale) || profile.locale;
    const system = systemPrompt({
      locale, userType: profile.user_type, interests: profile.interests ?? [], budgetLevel: profile.budget_level, hasKids: profile.has_kids,
      transport: profile.transport_pref, area: profile.area ?? undefined, location, nowIso: new Date().toISOString(),
    });

    const ctx: ToolCtx = { userId: user.id, lang: locale === 'ar' ? 'ar' : 'en', location, cards: [], liveChecks: 0 };
    const grounding: Grounding = { sources: [] };
    let steps = 0;
    let text = '';
    for (let round = 0; round < MAX_ROUNDS; round++) {
      let r: Awaited<ReturnType<typeof generate>>;
      try {
        r = await generate({ system, contents, functions: TOOLS, googleSearch: !process.env.GROQ_API_KEY });
      } catch (e) {
        // One bad tool call from the model (e.g. Groq "tool_use_failed") should not kill the chat:
        // log it, then retry once with tools, then answer without tools.
        req.log.error({ round, error: String(e).slice(0, 400) }, 'ai_call_failed');
        if (!process.env.GROQ_API_KEY && !process.env.GEMINI_API_KEY) throw new HttpError(503, 'ai_not_configured', 'AI key missing on the server (GROQ_API_KEY)');
        try { r = await generate({ system, contents, functions: TOOLS, googleSearch: false }); } catch (e2) {
          req.log.error({ round, error: String(e2).slice(0, 400) }, 'ai_retry_failed');
          try { r = await generate({ system: `${system}\n\nLive tools are unavailable for this reply: answer briefly from what you already know and say live checks are temporarily unavailable.`, contents }); } catch (e3) {
            req.log.error({ error: String(e3).slice(0, 400) }, 'ai_unavailable');
            throw new HttpError(503, 'ai_unavailable', String(e3).slice(0, 160));
          }
        }
      }
      if (r.blocked) { text = "I can't help with that one, but I'd love to help plan something fun in Qatar! 😊"; break; }
      if (r.grounding.searchSuggestionsHtml) grounding.searchSuggestionsHtml = r.grounding.searchSuggestionsHtml;
      for (const s of r.grounding.sources) if (!grounding.sources.some((x) => x.uri === s.uri)) grounding.sources.push(s);
      const calls = callsOf(r.content);
      contents.push(r.content);
      if (!calls.length) { text = textOf(r.content); break; }
      steps++;
      const results = await Promise.all(calls.map(async (c) => {
        try { return { name: c.name, id: c.id, response: await runTool(c.name, c.args ?? {}, ctx) }; } catch (e) {
          req.log.error({ tool: c.name, error: String(e) });
          return { name: c.name, id: c.id, response: { error: 'tool_failed', hint: 'Tell the user this live check failed right now; do not guess.' } };
        }
      }));
      contents.push({ role: 'user', parts: results.map((x) => ({ functionResponse: { name: x.name, id: x.id, response: x.response } })) });
    }
    if (!text) text = "Sorry, I couldn't finish that check right now. Could you try again in a moment? 🙏";
    const split = splitSuggestions(text);
    text = split.text || text;

    for (const x of ctx.sources ?? []) if (!grounding.sources.some((y) => y.uri === x.uri)) grounding.sources.push(x);
    const seen = new Set<string>();
    const cards = ctx.cards.filter((c) => { const k = JSON.stringify(c); if (seen.has(k)) return false; seen.add(k); return true; });
    const reply = {
      text, cards, sources: grounding.sources.slice(0, 5), searchSuggestionsHtml: grounding.searchSuggestionsHtml ?? null,
      steps: { thought: Math.max(1, steps), liveChecks: ctx.liveChecks + (grounding.sources.length ? 1 : 0) }, aiGenerated: true,
      suggestions: split.suggestions,
      guestLeft: guestLeft === null ? null : guestLeft - 1,
    };
    const [, saved] = await sql.begin(async (tx) => [
      await tx`insert into chat_messages (session_id, user_id, role, text) values (${sessionId}, ${user.id}, 'user', ${message})`,
      await tx`insert into chat_messages (session_id, user_id, role, text, payload) values (${sessionId}, ${user.id}, 'assistant', ${text}, ${tx.json(reply as never)}) returning id`,
    ]);
    return { sessionId, messageId: saved[0]?.id, reply };
  });

  // Mic button: audio is transcribed and not stored
  app.post('/transcribe', { bodyLimit: 6 * 1024 * 1024 }, async (req) => {
    const user = await requireUser(req);
    const b = (req.body ?? {}) as { audioBase64?: string; mimeType?: string; locale?: string };
    if (!b.audioBase64 || b.audioBase64.length > 4_000_000) throw new HttpError(400, 'audio_too_large');
    if (!/^audio\//.test(str(b.mimeType))) throw new HttpError(400, 'bad_mime');
    if ((await guestQuestionsLeft(user.id)) === 0) throw new HttpError(403, 'login_required', 'Sign in to keep chatting with Wayla');
    await consentedProfile(user.id);
    await rateLimit(user.id, 'voice', 3600, 60);
    return { text: await transcribe(b.audioBase64, str(b.mimeType), str(b.locale, 'en')) };
  });
}
