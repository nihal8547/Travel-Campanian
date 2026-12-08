// Auto-filled content: Google Places import/refresh, Gemini + Search discovery of events/offers, AI illustrations.
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { sql } from '../db.ts';
import { CONFIG } from '../env.ts';
import { HttpError } from '../http.ts';
import { generateImage } from '../providers/gemini.ts';
import { hasWebSearch, webFind } from '../providers/websearch.ts';
import { categoryOf, INDOOR, placeLocation, textSearch, type GPlace } from '../providers/google.ts';
import { inQatar } from '../planner/geo.ts';

const VISIT: Record<string, number> = { beach: 150, park: 75, museum: 120, mall: 120, souq: 90, food: 60, cafe: 45, attraction: 120, desert: 240, mosque: 30, sport: 90, kids: 120, other: 60 };
const SEED = [
  ['public beach', 'beach'], ['family park', 'park'], ['museum', 'museum'], ['shopping mall', 'mall'], ['souq', 'souq'], ['tourist attraction', 'attraction'],
  ['kids play area indoor', 'kids'], ['desert safari Sealine', 'desert'], ['Malabar restaurant', 'food'], ['biryani restaurant', 'food'], ['Arabic restaurant', 'food'],
  ['Indian restaurant', 'food'], ['Filipino restaurant', 'food'], ['Pakistani restaurant', 'food'], ['specialty coffee', 'cafe'], ['Corniche', 'park'], ['Katara', 'attraction'], ['The Pearl Qatar', 'attraction'],
] as const;
const PLACE_CATS = ['beach', 'park', 'museum', 'mall', 'souq', 'food', 'cafe', 'attraction', 'desert', 'mosque', 'sport', 'kids', 'nightlife', 'other'];

/** Google terms: we keep only the place ID and lat/lng (refreshed within 30 days) plus our own tags. */
async function upsertPlaces(list: GPlace[], forced?: string) {
  let n = 0;
  for (const p of list) {
    if (!p.location || !inQatar({ lat: p.location.latitude, lng: p.location.longitude })) continue;
    const category = forced && PLACE_CATS.includes(forced) ? forced : categoryOf(p);
    // do nothing on conflict: keeps admin edits (indoor/shaded/tags) on existing rows
    const r = await sql`insert into places (google_place_id, category, location, location_refreshed_at, indoor, typical_visit_min, status)
      values (${p.id}, ${category}, st_setsrid(st_makepoint(${p.location.longitude}, ${p.location.latitude}), 4326)::geography, now(), ${INDOOR.has(category)}, ${VISIT[category] ?? 60}, 'active')
      on conflict (google_place_id) do nothing`;
    n += r.count;
  }
  return n;
}

export async function placesSync(mode: 'import' | 'seed' | 'refresh', query?: string, category?: string) {
  if (mode === 'refresh') {
    const rows = await sql`select id, google_place_id from places where location_refreshed_at < now() - interval '25 days' and google_place_id is not null limit 500`;
    let refreshed = 0, closed = 0;
    for (const p of rows) {
      const loc = await placeLocation(p.google_place_id);
      if (loc) { await sql`update places set location = st_setsrid(st_makepoint(${loc.lng}, ${loc.lat}), 4326)::geography, location_refreshed_at = now() where id = ${p.id}`; refreshed++; }
      else { await sql`update places set status = 'closed' where id = ${p.id}`; closed++; }
    }
    return { refreshed, closed };
  }
  if (mode === 'import') {
    if (!query?.trim()) throw new HttpError(400, 'missing_query');
    return { imported: await upsertPlaces(await textSearch(query.slice(0, 200), { max: 20 }), category) };
  }
  let total = 0;
  for (const [q, cat] of SEED) total += await upsertPlaces(await textSearch(q, { max: 20 }).catch(() => []), cat);
  return { imported: total };
}

const EVENT_CATS = ['fireworks', 'concert', 'festival', 'sport', 'family', 'exhibition', 'food', 'religious', 'other'];
const OFFER_CATS = ['food', 'brunch', 'shopping', 'attraction', 'family', 'travel', 'other'];
const LOCAL_DT = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/;

/** Daily: find upcoming Qatar events and public offers. Everything lands as DRAFT with its source URL; an admin approves. */
export async function discover() {
  const today = new Date(Date.now() + 3 * 3600e3).toISOString().slice(0, 10);
  if (!hasWebSearch()) return { draftEvents: 0, draftOffers: 0, searchGrounding: false, note: 'Auto-discover needs a web search key: add TAVILY_API_KEY (free) to .env.' };
  const ev = await webFind<{ title: string; category: string; venue: string; start_local: string; end_local?: string; free?: boolean; price_min_qar?: number; ticket_url?: string; source_name: string; source_url: string }>(
    `Today is ${today}. List public events in Qatar in the next 14 days (fireworks, concerts, festivals, family events, exhibitions, sports). Prefer official sources: visitqatar.com, qatarcalendar, qm.org.qa, platinumlist, qtickets. Return ONLY a JSON array (max 15) of {"title","category" (one of ${EVENT_CATS.join('|')}),"venue","start_local" ("YYYY-MM-DD HH:mm" Doha time),"end_local","free","price_min_qar","ticket_url","source_name","source_url"}. Only include events with a real source URL and a confirmed date.`,
    [`events in Doha Qatar this week ${today.slice(0, 7)}`, `Qatar concerts festivals family events next 2 weeks`, `Visit Qatar events calendar ${today.slice(0, 7)}`, `Doha fireworks show ${today.slice(0, 7)}`],
    'source_url', { timeRange: 'month' },
  );
  let events = 0;
  for (const e of ev.items) {
    if (!e?.title || !e.source_url?.startsWith('https://') || !LOCAL_DT.test(e.start_local ?? '')) continue;
    const startsAt = new Date(`${e.start_local.replace(' ', 'T')}:00+03:00`).toISOString();
    const [dup] = await sql`select 1 from events where title_en ilike ${e.title} and starts_at between ${startsAt}::timestamptz - interval '1 day' and ${startsAt}::timestamptz + interval '1 day'`;
    if (dup) continue;
    const venue = (await textSearch(e.venue, { max: 1 }).catch(() => []))[0];
    if (!venue?.location || !inQatar({ lat: venue.location.latitude, lng: venue.location.longitude })) continue;
    await sql`insert into events (title_en, category, venue_name, location, starts_at, ends_at, is_free, price_min_qar, ticket_url, source_name, source_url, discovered_by, status)
      values (${e.title.slice(0, 200)}, ${EVENT_CATS.includes(e.category) ? e.category : 'other'}, ${venue.displayName?.text ?? e.venue},
        st_setsrid(st_makepoint(${venue.location.longitude}, ${venue.location.latitude}), 4326)::geography, ${startsAt},
        ${e.end_local && LOCAL_DT.test(e.end_local) ? new Date(`${e.end_local.replace(' ', 'T')}:00+03:00`).toISOString() : null},
        ${!!e.free}, ${typeof e.price_min_qar === 'number' ? Math.round(e.price_min_qar) : null}, ${e.ticket_url?.startsWith('https://') ? e.ticket_url : null},
        ${e.source_name?.slice(0, 80) ?? 'Web'}, ${e.source_url}, 'ai_search', 'draft')`.then(() => events++, () => {});
  }

  const of = await webFind<{ title: string; merchant: string; category: string; discount_text: string; ends: string; url: string }>(
    `Today is ${today}. List current public deals and offers in Qatar valid this week or later (restaurants, brunches, malls, attractions, family). Return ONLY a JSON array (max 15) of {"title","merchant","category" (one of ${OFFER_CATS.join('|')}),"discount_text","ends" ("YYYY-MM-DD"),"url"}. Only include offers with a real URL and an end date.`,
    [`Doha restaurant offers deals this week`, `Qatar brunch deals ${today.slice(0, 7)}`, `Qatar mall promotions family offers ${today.slice(0, 7)}`],
    'url', { timeRange: 'month' },
  );
  let offers = 0;
  for (const o of of.items) {
    if (!o?.title || !o.url?.startsWith('https://') || !/^\d{4}-\d{2}-\d{2}$/.test(o.ends ?? '') || o.ends < today) continue;
    const [dup] = await sql`select 1 from offers where title ilike ${o.title} and merchant_name ilike ${o.merchant ?? ''}`;
    if (dup) continue;
    await sql`insert into offers (title, merchant_name, category, discount_text, ends_at, url, source_url, source_type, discovered_by, status)
      values (${o.title.slice(0, 200)}, ${(o.merchant ?? 'Unknown').slice(0, 120)}, ${OFFER_CATS.includes(o.category) ? o.category : 'other'},
        ${o.discount_text?.slice(0, 120) ?? null}, ${new Date(`${o.ends}T23:59:00+03:00`).toISOString()}, ${o.url}, ${o.url}, 'web', 'ai_search', 'draft')`.then(() => offers++, () => {});
  }
  return { draftEvents: events, draftOffers: offers, searchGrounding: ev.grounded || of.grounded, via: ev.via };
}

const STYLE = 'Clean minimal flat illustration, soft off-white background, deep maroon (#7A1131) and warm gold (#E9C987) accents, subtle Qatari geometric star pattern, no text, no logos, no real people faces, square.';

/** AI illustration with Gemini image ("Nano Banana"), saved on the VPS disk. Shown with an "AI illustration" label in the app. */
export async function generateMedia(targetType: string, targetId: string, prompt?: string) {
  if (!['category', 'event', 'offer', 'area', 'place'].includes(targetType) || !/^[\w-]{1,80}$/.test(targetId)) throw new HttpError(400, 'bad_target');
  const subject = (prompt ?? `${targetType} ${targetId} in Qatar`).slice(0, 400);
  if (!process.env.GEMINI_API_KEY) throw new HttpError(503, 'image_ai_off', 'AI images need GEMINI_API_KEY with billing on (Groq cannot make images). You can upload your own image instead.');
  let img: { data: string; mimeType: string } | null;
  try { img = await generateImage(`${subject}. ${STYLE}`); } catch (e) {
    const m = String(e);
    if (m.includes(' 429')) throw new HttpError(402, 'image_quota', 'Your Gemini key has no free quota for images. Turn on billing in Google AI Studio, or upload your own image instead.');
    if (m.includes(' 400') || m.includes(' 404')) throw new HttpError(502, 'image_model', `Gemini image model not available (${process.env.GEMINI_IMAGE_MODEL ?? 'gemini-3.1-flash-image'}). Check GEMINI_IMAGE_MODEL.`);
    throw new HttpError(502, 'image_failed', 'Image service failed, try again later.');
  }
  if (!img) throw new HttpError(502, 'no_image', 'The AI did not return an image. Try a different prompt.');
  return saveMedia(targetType, targetId, img.data, img.mimeType, subject, true);
}

/** Admin uploads a photo or illustration they own the rights to. */
export async function uploadMedia(targetType: string, targetId: string, base64: string, mimeType: string) {
  if (!['category', 'event', 'offer', 'area', 'place'].includes(targetType) || !/^[\w-]{1,80}$/.test(targetId)) throw new HttpError(400, 'bad_target');
  if (!/^image\/(png|jpeg|webp)$/.test(mimeType)) throw new HttpError(400, 'bad_type', 'Use a PNG, JPG or WEBP image');
  if (!base64 || base64.length > 7_000_000) throw new HttpError(400, 'too_large', 'Image must be under 5 MB');
  return saveMedia(targetType, targetId, base64, mimeType, null, false);
}

async function saveMedia(targetType: string, targetId: string, base64: string, mimeType: string, subject: string | null, ai: boolean) {
  const img = { data: base64, mimeType };
  const ext = img.mimeType.includes('jpeg') ? 'jpg' : img.mimeType.includes('webp') ? 'webp' : 'png';
  const rel = `${targetType}/${targetId}-${Date.now()}.${ext}`;
  await mkdir(join(CONFIG.mediaDir(), targetType), { recursive: true });
  await writeFile(join(CONFIG.mediaDir(), rel), Buffer.from(img.data, 'base64'));
  await sql`insert into media (target_type, target_id, storage_path, is_ai_generated, prompt) values (${targetType}, ${targetId}, ${rel}, ${ai}, ${subject})
    on conflict (target_type, target_id) do update set storage_path = excluded.storage_path, is_ai_generated = excluded.is_ai_generated, prompt = excluded.prompt, created_at = now()`;
  return { url: `${CONFIG.publicUrl()}/media/${rel}`, path: rel };
}
