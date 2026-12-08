// Auto-fill places from Google Places API (New). Admin: {mode:'import', query, category?} or {mode:'seed'}.
// Cron: {mode:'refresh'} re-fetches lat/lng older than 25 days (Google allows caching lat/lng max 30 days).
import { admin, json, readJson, requireAdmin, requireCron, serve } from '../_shared/http.ts';
import { categoryOf, INDOOR, placeLocation, textSearch, type GPlace } from '../_shared/providers/google.ts';
import { inQatar } from '../_shared/planner/geo.ts';

const VISIT: Record<string, number> = { beach: 150, park: 75, museum: 120, mall: 120, souq: 90, food: 60, cafe: 45, attraction: 120, desert: 240, mosque: 30, sport: 90, kids: 120, other: 60 };
const SEED = [
  ['public beach', 'beach'], ['family park', 'park'], ['museum', 'museum'], ['shopping mall', 'mall'], ['souq', 'souq'], ['tourist attraction', 'attraction'],
  ['kids play area indoor', 'kids'], ['desert safari Sealine', 'desert'], ['Malabar restaurant', 'food'], ['biryani restaurant', 'food'], ['Arabic restaurant', 'food'],
  ['Indian restaurant', 'food'], ['Filipino restaurant', 'food'], ['Pakistani restaurant', 'food'], ['specialty coffee', 'cafe'], ['Corniche', 'park'], ['Katara', 'attraction'], ['The Pearl Qatar', 'attraction'],
] as const;

async function upsert(list: GPlace[], forced?: string) {
  const rows = list.filter((p) => p.location && inQatar({ lat: p.location.latitude, lng: p.location.longitude })).map((p) => {
    const category = forced ?? categoryOf(p);
    return { google_place_id: p.id, category, location: `POINT(${p.location!.longitude} ${p.location!.latitude})`, location_refreshed_at: new Date().toISOString(),
      indoor: INDOOR.has(category), typical_visit_min: VISIT[category] ?? 60, status: 'active' };
  });
  if (!rows.length) return 0;
  // ignoreDuplicates keeps admin edits (indoor/shaded/tags) on existing rows
  const { error, count } = await admin().from('places').upsert(rows, { onConflict: 'google_place_id', ignoreDuplicates: true, count: 'exact' });
  if (error) throw error;
  return count ?? rows.length;
}

serve(async (req) => {
  const isCron = !!req.headers.get('x-cron-secret');
  if (isCron) requireCron(req); else await requireAdmin(req);
  const body = await readJson<{ mode: 'import' | 'seed' | 'refresh'; query?: string; category?: string }>(req);
  const db = admin();

  if (body.mode === 'refresh') {
    const cutoff = new Date(Date.now() - 25 * 864e5).toISOString();
    const { data } = await db.from('places').select('id,google_place_id').lt('location_refreshed_at', cutoff).not('google_place_id', 'is', null).limit(500);
    let refreshed = 0, closed = 0;
    for (const p of data ?? []) {
      const loc = await placeLocation(p.google_place_id!);
      if (loc) { await db.from('places').update({ location: `POINT(${loc.lng} ${loc.lat})`, location_refreshed_at: new Date().toISOString() }).eq('id', p.id); refreshed++; }
      else { await db.from('places').update({ status: 'closed' }).eq('id', p.id); closed++; }
    }
    return json({ refreshed, closed });
  }
  if (body.mode === 'import') {
    const found = await textSearch(body.query ?? '', { max: 20 });
    return json({ imported: await upsert(found, body.category) });
  }
  if (body.mode === 'seed') {
    let total = 0;
    for (const [q, cat] of SEED) total += await upsert(await textSearch(q, { max: 20 }).catch(() => []), cat);
    return json({ imported: total });
  }
  return json({ error: 'bad_mode' }, 400);
});
