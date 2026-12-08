// Wayla chat + voice. The AI drafts with our tools; our code builds the cards.
// POST /chat/stream sends live progress (status lines, cards, answer text word by word) as NDJSON; POST /chat returns it all at once.
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { sql } from '../db.ts';
import { CONFIG } from '../env.ts';
import { HttpError, isUuid, rateLimit, requireUser, str } from '../http.ts';
import { callsOf, generate, textOf, transcribe, type Content, type Grounding } from '../providers/gemini.ts';
import { DECLS, runTool, type ToolCtx } from '../wayla/tools.ts';
import { systemPrompt } from '../wayla/prompt.ts';
import { splitSuggestions } from '../wayla/suggestions.ts';
import { inQatar } from '../planner/geo.ts';
import { metnoHourly } from '../providers/metno.ts';
import { dohaRush, weatherAt } from '../providers/google.ts';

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


type ChatBody = { sessionId?: string; message?: string; location?: { lat: number; lng: number }; locale?: string };
export type ChatEvent =
  | { type: 'session'; sessionId: string }
  | { type: 'status'; text: string }
  | { type: 'card'; card: ToolCtx['cards'][number] }
  | { type: 'delta'; text: string }
  | { type: 'reset' }
  | { type: 'done'; sessionId: string; messageId?: string; reply: Record<string, unknown> }
  | { type: 'error'; error: string; message?: string };

const STATUS: Record<string, (a: Record<string, unknown>) => string> = {
  search_places: (a) => `🔎 Finding the best spots${a.query ? `: ${String(a.query).slice(0, 40)}` : ''}`,
  get_weather: (a) => `🌦️ Checking the weather${a.place_name ? ` at ${String(a.place_name).slice(0, 40)}` : ''}`,
  get_route: (a) => `🚗 Checking traffic${a.to_name ? ` to ${String(a.to_name).slice(0, 40)}` : ''}`,
  list_events: () => '🎉 Checking events',
  search_offers: () => '🏷️ Checking offers',
  web_search: (a) => `🌐 Searching online${a.query ? `: ${String(a.query).slice(0, 40)}` : ''}`,
  search_flights: (a) => `✈️ Checking fares${a.to ? ` to ${String(a.to)}` : ''}`,
  create_fare_alert: () => '🔔 Setting your fare alert',
  make_plan: () => '🗺️ Building and checking your plan',
};

/** Checks that must pass before any AI call (they answer with normal HTTP errors). */
async function prepare(req: FastifyRequest) {
  const user = await requireUser(req);
  const body = (req.body ?? {}) as ChatBody;
  const message = str(body.message).trim().slice(0, 2000);
  if (!message) throw new HttpError(400, 'empty_message');
  const guestLeft = await guestQuestionsLeft(user.id);
  if (guestLeft === 0) throw new HttpError(403, 'login_required', 'Sign in to keep chatting with Wayla');
  await rateLimit(user.id, 'chat', 3600, CONFIG.maxChatPerUserPerHour());
  const profile = await consentedProfile(user.id);
  return { user, body, message, guestLeft, profile };
}

/** Live facts put straight into the prompt, so every answer starts from real "now" data even before any tool call. */
async function liveNow(at: { lat: number; lng: number }, label: string): Promise<string> {
  const now = new Date().toISOString();
  let weather = '';
  try {
    const w = weatherAt(await metnoHourly(at, 6), now);
    if (w) weather = `${label} weather now: ${Math.round(w.tempC)}°C (feels ${Math.round(w.feelsLikeC)}°C), ${w.condition ?? ''}${w.windKph !== undefined ? `, wind ${w.windKph} km/h` : ''}${w.rainProb !== undefined ? `, rain chance ${Math.round(w.rainProb)}%` : ''} (MET Norway, live).`;
  } catch { /* weather is a bonus here */ }
  return `LIVE NOW (already checked, use it; call get_weather only for another time or place): ${weather || 'weather not available right now.'} Usual Doha traffic right now: ${dohaRush(now)}.`;
}

async function runChat(req: FastifyRequest, p: Awaited<ReturnType<typeof prepare>>, emit: (e: ChatEvent) => void, stream: boolean) {
  const { user, body, message, guestLeft, profile } = p;
  let sessionId = isUuid(body.sessionId) ? body.sessionId : undefined;
  if (sessionId) { const [s] = await sql`select id from chat_sessions where id = ${sessionId} and user_id = ${user.id}`; if (!s) sessionId = undefined; }
  if (!sessionId) sessionId = (await sql`insert into chat_sessions (user_id) values (${user.id}) returning id`)[0].id as string;
  emit({ type: 'session', sessionId });

  const history = await sql`select role, text from chat_messages where session_id = ${sessionId} order by created_at desc limit ${Number(process.env.CHAT_HISTORY_MESSAGES || 8)}`;
  const contents: Content[] = [...history].reverse().map((m) => ({ role: m.role === 'user' ? 'user' : 'model', parts: [{ text: (m.text as string).slice(0, 600) }] }));
  contents.push({ role: 'user', parts: [{ text: message }] });

  const loc = body.location;
  const location = loc && typeof loc.lat === 'number' && typeof loc.lng === 'number' && inQatar(loc) ? { lat: loc.lat, lng: loc.lng } : undefined;
  const locale = str(body.locale) || profile.locale;
  emit({ type: 'status', text: '✨ Reading your question' });
  const system = `${systemPrompt({
    locale, userType: profile.user_type, interests: profile.interests ?? [], budgetLevel: profile.budget_level, hasKids: profile.has_kids,
    transport: profile.transport_pref, area: profile.area ?? undefined, location, nowIso: new Date().toISOString(),
  })}\n\n${await liveNow(location ?? { lat: 25.2854, lng: 51.531 }, location ? 'Your spot' : 'Doha')}`;

  const ctx: ToolCtx = { userId: user.id, lang: locale === 'ar' ? 'ar' : 'en', location, cards: [], liveChecks: 1 };
  const grounding: Grounding = { sources: [] };
  let steps = 0;
  let text = '';
  let sentCards = 0;
  const flushCards = () => { for (; sentCards < ctx.cards.length; sentCards++) emit({ type: 'card', card: ctx.cards[sentCards] }); };

  // Streams visible text only: the [[options: …]] line is held back and becomes tap buttons at the end.
  let streamed = '';
  let shown = 0;
  const onDelta = stream ? (d: string) => {
    streamed += d;
    const cut = streamed.indexOf('[[');
    let visible = cut >= 0 ? streamed.slice(0, cut) : streamed;
    if (cut < 0 && visible.endsWith('[')) visible = visible.slice(0, -1);
    if (visible.length > shown) { emit({ type: 'delta', text: visible.slice(shown) }); shown = visible.length; }
  } : undefined;
  const resetStream = () => { if (shown) emit({ type: 'reset' }); streamed = ''; shown = 0; };

  for (let round = 0; round < MAX_ROUNDS; round++) {
    let r: Awaited<ReturnType<typeof generate>>;
    try {
      r = await generate({ system, contents, functions: TOOLS, googleSearch: !process.env.GROQ_API_KEY, onDelta });
    } catch (e) {
      // A bad tool call or a dropped stream should not kill the chat: retry once with tools, then answer without tools.
      req.log.error({ round, error: String(e).slice(0, 400) }, 'ai_call_failed');
      resetStream();
      if (!process.env.GROQ_API_KEY && !process.env.GEMINI_API_KEY) throw new HttpError(503, 'ai_not_configured', 'AI key missing on the server (GROQ_API_KEY)');
      try { r = await generate({ system, contents, functions: TOOLS, googleSearch: false, onDelta }); } catch (e2) {
        req.log.error({ round, error: String(e2).slice(0, 400) }, 'ai_retry_failed');
        resetStream();
        try { r = await generate({ system: `${system}\n\nLive tools are unavailable for this reply: answer briefly from what you already know and say live checks are temporarily unavailable.`, contents, onDelta }); } catch (e3) {
          req.log.error({ error: String(e3).slice(0, 400) }, 'ai_unavailable');
          throw new HttpError(503, 'ai_unavailable', String(e3).slice(0, 160));
        }
      }
    }
    if (r.blocked) { resetStream(); text = "I can't help with that one, but I'd love to help plan something fun in Qatar! 😊"; break; }
    if (r.grounding.searchSuggestionsHtml) grounding.searchSuggestionsHtml = r.grounding.searchSuggestionsHtml;
    for (const s of r.grounding.sources) if (!grounding.sources.some((x) => x.uri === s.uri)) grounding.sources.push(s);
    const calls = callsOf(r.content);
    contents.push(r.content);
    if (!calls.length) { text = textOf(r.content); break; }
    resetStream(); // text before a tool call is only "let me check…" filler
    steps++;
    for (const c of calls) emit({ type: 'status', text: (STATUS[c.name] ?? (() => '🔄 Checking live info'))(c.args ?? {}) });
    const results = await Promise.all(calls.map(async (c) => {
      try { return { name: c.name, id: c.id, response: await runTool(c.name, c.args ?? {}, ctx) }; } catch (e) {
        req.log.error({ tool: c.name, error: String(e) });
        return { name: c.name, id: c.id, response: { error: 'tool_failed', hint: 'Tell the user this live check failed right now; do not guess.' } };
      }
    }));
    flushCards();
    contents.push({ role: 'user', parts: results.map((x) => ({ functionResponse: { name: x.name, id: x.id, response: x.response } })) });
    emit({ type: 'status', text: '✍️ Putting your answer together' });
  }
  if (!text) { resetStream(); text = "Sorry, I couldn't finish that check right now. Could you try again in a moment? 🙏"; }
  const split = splitSuggestions(text);
  text = split.text || text;
  if (stream && !shown) emit({ type: 'delta', text });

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
  const out = { sessionId: sessionId!, messageId: saved[0]?.id as string | undefined, reply };
  emit({ type: 'done', ...out });
  return out;
}

export async function waylaRoutes(app: FastifyInstance) {
  app.post('/chat', async (req) => runChat(req, await prepare(req), () => {}, false));

  // Live version: one JSON object per line. Errors found before the AI starts come back as normal HTTP errors.
  app.post('/chat/stream', async (req, reply) => {
    const p = await prepare(req);
    reply.hijack();
    const res = reply.raw;
    res.writeHead(200, {
      'Content-Type': 'application/x-ndjson; charset=utf-8', 'Cache-Control': 'no-cache, no-transform',
      'X-Accel-Buffering': 'no', Connection: 'keep-alive', 'Access-Control-Allow-Origin': '*',
    });
    const emit = (e: ChatEvent) => { if (!res.writableEnded) res.write(`${JSON.stringify(e)}\n`); };
    const ping = setInterval(() => emit({ type: 'status', text: '' }), 15000);
    try { await runChat(req, p, emit, true); } catch (e) {
      const err = e instanceof HttpError ? e : undefined;
      if (!err) req.log.error({ error: String(e).slice(0, 400) }, 'chat_stream_failed');
      emit({ type: 'error', error: err?.code ?? 'server_error', message: err?.message });
    } finally { clearInterval(ping); res.end(); }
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
