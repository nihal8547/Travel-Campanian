// Cron daily: auto-find upcoming Qatar events and public offers with Gemini + Google Search grounding.
// Everything lands as DRAFT with its source URL; an admin approves in one tap. Nothing auto-publishes.
import { admin, json, requireAdmin, requireCron, serve } from '../_shared/http.ts';
import { generate, textOf } from '../_shared/providers/gemini.ts';
import { textSearch } from '../_shared/providers/google.ts';
import { inQatar } from '../_shared/planner/geo.ts';

const EVENT_CATS = ['fireworks', 'concert', 'festival', 'sport', 'family', 'exhibition', 'food', 'religious', 'other'];
const OFFER_CATS = ['food', 'brunch', 'shopping', 'attraction', 'family', 'travel', 'other'];

async function ask<T>(prompt: string): Promise<{ items: T[]; sources: string[] }> {
  const r = await generate({ googleSearch: true, temperature: 0.1, contents: [{ role: 'user', parts: [{ text: prompt }] }] });
  const raw = textOf(r.content).replace(/^```(json)?/m, '').replace(/```\s*$/m, '').trim();
  try { return { items: JSON.parse(raw) as T[], sources: r.grounding.sources.map((s) => s.uri) }; } catch { return { items: [], sources: [] }; }
}

serve(async (req) => {
  if (req.headers.get('x-cron-secret')) requireCron(req); else await requireAdmin(req);
  const db = admin();
  const today = new Date(Date.now() + 3 * 3600e3).toISOString().slice(0, 10);

  const ev = await ask<{ title: string; category: string; venue: string; start_local: string; end_local?: string; free?: boolean; price_min_qar?: number; ticket_url?: string; source_name: string; source_url: string }>(
    `Today is ${today}. List public events in Qatar in the next 14 days (fireworks, concerts, festivals, family events, exhibitions, sports). Prefer official sources: visitqatar.com, qatarcalendar, qm.org.qa, platinumlist, qtickets. Return ONLY a JSON array (max 15) of {"title","category" (one of ${EVENT_CATS.join('|')}),"venue","start_local" ("YYYY-MM-DD HH:mm" Doha time),"end_local","free","price_min_qar","ticket_url","source_name","source_url"}. Only include events with a real source URL and a confirmed date.`,
  );
  let events = 0;
  for (const e of ev.items) {
    if (!e?.title || !e.source_url?.startsWith('https://') || !/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/.test(e.start_local ?? '')) continue;
    const startsAt = new Date(`${e.start_local.replace(' ', 'T')}:00+03:00`).toISOString();
    const { count } = await db.from('events').select('id', { count: 'exact', head: true }).ilike('title_en', e.title).gte('starts_at', new Date(new Date(startsAt).getTime() - 864e5).toISOString()).lte('starts_at', new Date(new Date(startsAt).getTime() + 864e5).toISOString());
    if (count) continue;
    const venue = (await textSearch(e.venue, { max: 1 }).catch(() => []))[0];
    if (!venue?.location || !inQatar({ lat: venue.location.latitude, lng: venue.location.longitude })) continue;
    const { error } = await db.from('events').insert({
      title_en: e.title.slice(0, 200), category: EVENT_CATS.includes(e.category) ? e.category : 'other', venue_name: venue.displayName?.text ?? e.venue,
      location: `POINT(${venue.location.longitude} ${venue.location.latitude})`, starts_at: startsAt,
      ends_at: e.end_local && /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/.test(e.end_local) ? new Date(`${e.end_local.replace(' ', 'T')}:00+03:00`).toISOString() : null,
      is_free: !!e.free, price_min_qar: e.price_min_qar ?? null, ticket_url: e.ticket_url?.startsWith('https://') ? e.ticket_url : null,
      has_fireworks: e.category === 'fireworks', source_name: e.source_name?.slice(0, 80) ?? 'Web', source_url: e.source_url, discovered_by: 'ai_search', status: 'draft',
    });
    if (!error) events++;
  }

  const of = await ask<{ title: string; merchant: string; category: string; discount_text: string; ends: string; url: string }>(
    `Today is ${today}. List current public deals and offers in Qatar valid this week or later (restaurants, brunches, malls, attractions, family). Return ONLY a JSON array (max 15) of {"title","merchant","category" (one of ${OFFER_CATS.join('|')}),"discount_text","ends" ("YYYY-MM-DD"),"url"}. Only include offers with a real URL and an end date.`,
  );
  let offers = 0;
  for (const o of of.items) {
    if (!o?.title || !o.url?.startsWith('https://') || !/^\d{4}-\d{2}-\d{2}$/.test(o.ends ?? '') || o.ends < today) continue;
    const { count } = await db.from('offers').select('id', { count: 'exact', head: true }).ilike('title', o.title).ilike('merchant_name', o.merchant ?? '');
    if (count) continue;
    const { error } = await db.from('offers').insert({ title: o.title.slice(0, 200), merchant_name: (o.merchant ?? 'Unknown').slice(0, 120), category: OFFER_CATS.includes(o.category) ? o.category : 'other',
      discount_text: o.discount_text?.slice(0, 120), ends_at: new Date(`${o.ends}T23:59:00+03:00`).toISOString(), url: o.url, source_url: o.url, source_type: 'web', discovered_by: 'ai_search', status: 'draft' });
    if (!error) offers++;
  }
  return json({ draftEvents: events, draftOffers: offers });
});
