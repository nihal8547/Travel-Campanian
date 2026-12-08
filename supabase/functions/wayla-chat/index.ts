// POST { sessionId?, message, location?: {lat,lng}, locale? }
// Wayla: Gemini drafts with our tools + Google Search grounding; our code builds the cards from tool data.
import { admin, HttpError, json, rateLimit, readJson, requireUser, serve } from '../_shared/http.ts';
import { CONFIG } from '../_shared/env.ts';
import { callsOf, generate, textOf, type Content, type Grounding } from '../_shared/providers/gemini.ts';
import { DECLS, runTool, type ToolCtx } from '../_shared/wayla/tools.ts';
import { systemPrompt } from '../_shared/wayla/prompt.ts';
import { inQatar } from '../_shared/planner/geo.ts';

const MAX_ROUNDS = 5;

serve(async (req) => {
  const user = await requireUser(req);
  const body = await readJson<{ sessionId?: string; message: string; location?: { lat: number; lng: number }; locale?: string }>(req);
  const message = (body.message ?? '').trim().slice(0, 2000);
  if (!message) throw new HttpError(400, 'empty_message');
  await rateLimit(user.id, 'chat', 3600, CONFIG.maxChatPerUserPerHour());

  const db = admin();
  const { data: profile } = await db.from('profiles').select('locale,user_type,interests,budget_level,has_kids,transport_pref,ai_consent_at,areas(name_en)').eq('id', user.id).single();
  // Play User Data policy (July 2026): explicit consent before user content goes to a third-party AI model
  if (!profile?.ai_consent_at) throw new HttpError(403, 'ai_consent_required');

  let sessionId = body.sessionId;
  if (sessionId) {
    const { data } = await db.from('chat_sessions').select('id').eq('id', sessionId).eq('user_id', user.id).maybeSingle();
    if (!data) sessionId = undefined;
  }
  if (!sessionId) sessionId = (await db.from('chat_sessions').insert({ user_id: user.id }).select('id').single()).data!.id;

  const { data: history } = await db.from('chat_messages').select('role,text').eq('session_id', sessionId).order('created_at', { ascending: false }).limit(12);
  const contents: Content[] = (history ?? []).reverse().map((m) => ({ role: m.role === 'user' ? 'user' : 'model', parts: [{ text: m.text }] }));
  contents.push({ role: 'user', parts: [{ text: message }] });

  const location = body.location && inQatar(body.location) ? body.location : undefined;
  const locale = body.locale ?? profile.locale;
  const system = systemPrompt({
    locale, userType: profile.user_type, interests: profile.interests ?? [], budgetLevel: profile.budget_level, hasKids: profile.has_kids,
    transport: profile.transport_pref, area: (profile.areas as { name_en?: string } | null)?.name_en, location, nowIso: new Date().toISOString(),
  });

  const ctx: ToolCtx = { userId: user.id, lang: locale === 'ar' ? 'ar' : 'en', location, cards: [], liveChecks: 0 };
  const grounding: Grounding = { sources: [] };
  let steps = 0;
  let text = '';
  for (let round = 0; round < MAX_ROUNDS; round++) {
    const r = await generate({ system, contents, functions: DECLS, googleSearch: true });
    if (r.blocked) { text = "I can't help with that one, but I'd love to help plan something fun in Qatar! 😊"; break; }
    if (r.grounding.searchSuggestionsHtml) grounding.searchSuggestionsHtml = r.grounding.searchSuggestionsHtml;
    for (const s of r.grounding.sources) if (!grounding.sources.some((x) => x.uri === s.uri)) grounding.sources.push(s);
    const calls = callsOf(r.content);
    contents.push(r.content);
    if (!calls.length) { text = textOf(r.content); break; }
    steps++;
    const results = await Promise.all(calls.map(async (c) => {
      try { return { name: c.name, id: c.id, response: await runTool(c.name, c.args ?? {}, ctx) }; } catch (e) {
        console.error(JSON.stringify({ tool: c.name, error: String(e) }));
        return { name: c.name, id: c.id, response: { error: 'tool_failed', hint: 'Tell the user this live check failed right now; do not guess.' } };
      }
    }));
    contents.push({ role: 'user', parts: results.map((x) => ({ functionResponse: { name: x.name, id: x.id, response: x.response } })) });
  }
  if (!text) text = "Sorry, I couldn't finish that check right now. Could you try again in a moment? 🙏";

  const reply = {
    text,
    cards: ctx.cards,
    sources: grounding.sources.slice(0, 5),
    searchSuggestionsHtml: grounding.searchSuggestionsHtml ?? null,
    steps: { thought: Math.max(1, steps), liveChecks: ctx.liveChecks + (grounding.sources.length ? 1 : 0) },
    aiGenerated: true,
  };
  const { data: saved } = await db.from('chat_messages').insert([
    { session_id: sessionId, user_id: user.id, role: 'user', text: message },
    { session_id: sessionId, user_id: user.id, role: 'assistant', text, payload: reply },
  ]).select('id,role');
  return json({ sessionId, messageId: saved?.find((m) => m.role === 'assistant')?.id, reply });
});
