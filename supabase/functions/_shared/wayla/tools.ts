import type { FunctionDecl } from '../providers/gemini.ts';
import type { Check, LatLng, PlanDraft, StopInput } from '../planner/types.ts';
import { categoryOf, computeRoute, costPp, hourlyWeather, INDOOR, photoUri, placeDetails, textSearch, weatherAt } from '../providers/google.ts';
import { cheapestFares, toIata } from '../providers/flights.ts';
import { liveFacts } from '../providers/facts.ts';
import { verifyPlan, summaryChecks } from '../planner/verify.ts';
import { decodePolyline, inQatar, thin, distanceM } from '../planner/geo.ts';
import { dohaClock, dohaToIso } from '../planner/time.ts';
import { admin } from '../http.ts';

export type Card =
  | { type: 'checks'; title: string; rows: Check[]; source: string; actions?: { label: string; url: string }[] }
  | { type: 'places'; items: { placeId: string; name: string; category: string; rating?: number; ratingCount?: number; costQarPp?: number; openNow?: boolean; photoUrl?: string | null; photoBy?: string; mapsUrl?: string }[] }
  | { type: 'map'; from: string; to: string; minutes: number; km: number; traffic: string; points: LatLng[] }
  | { type: 'plan'; planId: string; title: string; status: string; stops: { name: string; time: string; checks: Check[] }[]; summary: Check[]; fixes: string[]; issues: string[]; rounds: number };

export interface ToolCtx { userId: string; lang: string; location?: LatLng; cards: Card[]; liveChecks: number }

const num = (v: unknown, d?: number) => (typeof v === 'number' ? v : typeof v === 'string' && v !== '' && !Number.isNaN(Number(v)) ? Number(v) : d);
const str = (v: unknown, d = '') => (typeof v === 'string' ? v : d);

export const DECLS: FunctionDecl[] = [
  { name: 'search_places', description: 'Find real places in Qatar on Google Maps (restaurants, beaches, parks, museums, malls...). Returns name, place_id, rating, review count, location, price, open now.',
    parameters: { type: 'object', properties: { query: { type: 'string', description: 'e.g. "Malabar biryani", "family beach", "indoor kids play"' }, near_lat: { type: 'number' }, near_lng: { type: 'number' }, radius_km: { type: 'number' }, open_now: { type: 'boolean' }, indoor_only: { type: 'boolean' }, min_rating: { type: 'number' } }, required: ['query'] } },
  { name: 'get_weather', description: 'Hourly weather forecast at a place and time (temperature, feels-like, wind, rain chance).',
    parameters: { type: 'object', properties: { lat: { type: 'number' }, lng: { type: 'number' }, time_iso: { type: 'string', description: 'ISO time, default now' }, place_name: { type: 'string' } }, required: ['lat', 'lng'] } },
  { name: 'get_route', description: 'Live traffic-aware drive time (or metro/walk) between two points, with a route map.',
    parameters: { type: 'object', properties: { from_lat: { type: 'number' }, from_lng: { type: 'number' }, from_name: { type: 'string' }, to_lat: { type: 'number' }, to_lng: { type: 'number' }, to_name: { type: 'string' }, depart_iso: { type: 'string' }, mode: { type: 'string', enum: ['car', 'metro', 'walk'] } }, required: ['to_lat', 'to_lng', 'to_name'] } },
  { name: 'list_events', description: 'Verified events in Qatar from our calendar (fireworks, concerts, festivals) with time, price, tickets, metro and parking info.',
    parameters: { type: 'object', properties: { date: { type: 'string', description: 'YYYY-MM-DD, default today' }, days: { type: 'number', description: 'how many days from date, default 1' }, query: { type: 'string' }, category: { type: 'string' } } } },
  { name: 'search_offers', description: 'Verified deals and offers in Qatar (brunch, family, shopping, attractions) that are live now.',
    parameters: { type: 'object', properties: { query: { type: 'string' }, category: { type: 'string', enum: ['food', 'brunch', 'shopping', 'attraction', 'family', 'travel', 'other'] } } } },
  { name: 'search_flights', description: 'Recent cheapest fares from Doha (or another city) to a destination for a month. Prices may change; booking is on the partner site.',
    parameters: { type: 'object', properties: { from: { type: 'string', description: 'city or IATA, default DOH' }, to: { type: 'string', description: 'city or IATA e.g. Kochi, COK' }, month: { type: 'string', description: 'YYYY-MM' }, direct_only: { type: 'boolean' } }, required: ['to', 'month'] } },
  { name: 'create_fare_alert', description: 'Notify the user when a fare drops under a price. Only call after the user agrees.',
    parameters: { type: 'object', properties: { to: { type: 'string' }, month: { type: 'string' }, max_price_qar: { type: 'number' } }, required: ['to', 'month', 'max_price_qar'] } },
  { name: 'make_plan', description: 'Build and VERIFY a timed plan from places found with search_places (and events from list_events). The user approves it in the app afterwards.',
    parameters: { type: 'object', properties: {
      title: { type: 'string' }, date: { type: 'string', description: 'YYYY-MM-DD' }, start_time: { type: 'string', description: 'HH:mm Doha time' },
      party_size: { type: 'number' }, budget_qar_pp: { type: 'number' }, transport: { type: 'string', enum: ['car', 'metro', 'taxi', 'walk', 'mixed'] },
      stops: { type: 'array', items: { type: 'object', properties: { name: { type: 'string' }, google_place_id: { type: 'string' }, event_id: { type: 'string' }, lat: { type: 'number' }, lng: { type: 'number' }, category: { type: 'string' }, visit_minutes: { type: 'number' }, fixed_start_time: { type: 'string', description: 'HH:mm for events' }, est_cost_qar_pp: { type: 'number' } }, required: ['name', 'visit_minutes'] } },
    }, required: ['title', 'date', 'start_time', 'stops'] } },
];

export async function runTool(name: string, args: Record<string, unknown>, ctx: ToolCtx): Promise<Record<string, unknown>> {
  switch (name) {
    case 'search_places': return searchPlaces(args, ctx);
    case 'get_weather': return getWeather(args, ctx);
    case 'get_route': return getRoute(args, ctx);
    case 'list_events': return listEvents(args, ctx);
    case 'search_offers': return searchOffers(args, ctx);
    case 'search_flights': return searchFlights(args, ctx);
    case 'create_fare_alert': return createFareAlert(args, ctx);
    case 'make_plan': return makePlan(args, ctx);
    default: return { error: 'unknown_tool' };
  }
}

async function searchPlaces(a: Record<string, unknown>, ctx: ToolCtx) {
  const near = num(a.near_lat) && num(a.near_lng) ? { lat: num(a.near_lat)!, lng: num(a.near_lng)! } : ctx.location;
  let found = await textSearch(str(a.query), { near, radiusM: (num(a.radius_km, 15)!) * 1000, openNow: a.open_now === true, minRating: num(a.min_rating), lang: ctx.lang, max: 8 });
  ctx.liveChecks++;
  if (a.indoor_only) found = found.filter((p) => INDOOR.has(categoryOf(p)));
  found = found.filter((p) => p.location && inQatar({ lat: p.location.latitude, lng: p.location.longitude }));
  const top = found.slice(0, 6);
  // photos for the first 3 only (Place Photos is a paid SKU)
  const photos = await Promise.all(top.slice(0, 3).map((p) => (p.photos?.[0] ? photoUri(p.photos[0].name, 600) : Promise.resolve(null))));
  ctx.cards.push({ type: 'places', items: top.slice(0, 4).map((p, i) => ({
    placeId: p.id, name: p.displayName?.text ?? '', category: categoryOf(p), rating: p.rating, ratingCount: p.userRatingCount, costQarPp: costPp(p),
    openNow: p.currentOpeningHours?.openNow, photoUrl: photos[i] ?? null, photoBy: p.photos?.[0]?.authorAttributions?.[0]?.displayName,
  })) });
  return { places: top.map((p) => ({ place_id: p.id, name: p.displayName?.text, category: categoryOf(p), rating: p.rating, reviews: p.userRatingCount, lat: p.location?.latitude, lng: p.location?.longitude, cost_qar_pp: costPp(p), open_now: p.currentOpeningHours?.openNow, distance_km: near && p.location ? Math.round(distanceM(near, { lat: p.location.latitude, lng: p.location.longitude }) / 100) / 10 : undefined })) };
}

async function getWeather(a: Record<string, unknown>, ctx: ToolCtx) {
  const at = { lat: num(a.lat)!, lng: num(a.lng)! };
  const time = str(a.time_iso) || new Date().toISOString();
  const hours = await hourlyWeather(at, 72);
  ctx.liveChecks++;
  const w = weatherAt(hours, time);
  if (!w) return { error: 'no_forecast' };
  const hot = w.feelsLikeC >= 38;
  ctx.cards.push({ type: 'checks', title: `${str(a.place_name) || 'Weather'} · ${dohaClock(time)}`, source: 'Google Weather', rows: [
    { key: 'temp', label: 'Temp', value: `${Math.round(w.tempC)}°C`, note: `Feels like ${Math.round(w.feelsLikeC)}°C · forecast`, status: hot ? 'warn' : 'good', kind: 'forecast', icon: 'sun' },
    ...(w.windKph !== undefined ? [{ key: 'wind', label: 'Wind', value: `${Math.round(w.windKph)} km/h`, note: w.condition ?? '', status: (w.windKph > 35 ? 'warn' : 'good') as 'warn' | 'good', kind: 'forecast' as const, icon: 'wind' as const }] : []),
  ] });
  return { temp_c: w.tempC, feels_like_c: w.feelsLikeC, wind_kph: w.windKph, rain_probability: w.rainProb, condition: w.condition, too_hot_outdoors: hot };
}

async function getRoute(a: Record<string, unknown>, ctx: ToolCtx) {
  const from = num(a.from_lat) && num(a.from_lng) ? { lat: num(a.from_lat)!, lng: num(a.from_lng)! } : ctx.location;
  if (!from) return { error: 'need_start_location', hint: 'Ask the user where they start from, or which area.' };
  const to = { lat: num(a.to_lat)!, lng: num(a.to_lng)! };
  const mode = str(a.mode) === 'metro' ? 'TRANSIT' : str(a.mode) === 'walk' ? 'WALK' : 'DRIVE';
  const depart = str(a.depart_iso) || new Date().toISOString();
  let r;
  try { r = await computeRoute(from, to, depart, mode); } catch {
    if (mode === 'TRANSIT') return { error: 'transit_not_available', hint: 'Google transit data is limited in Qatar; suggest the Karwa or Moovit app for metro and bus times.' };
    throw new Error('route_failed');
  }
  ctx.liveChecks++;
  const points = r.polyline ? thin(decodePolyline(r.polyline), 40) : [from, to];
  ctx.cards.push({ type: 'map', from: str(a.from_name, 'You'), to: str(a.to_name), minutes: r.minutes, km: r.distanceKm, traffic: r.trafficLevel, points });
  return { minutes: r.minutes, minutes_without_traffic: r.staticMinutes, distance_km: r.distanceKm, traffic: r.trafficLevel };
}

async function listEvents(a: Record<string, unknown>, ctx: ToolCtx) {
  const today = new Date(Date.now() + 3 * 3600e3).toISOString().slice(0, 10);
  const date = str(a.date) || today;
  const from = dohaToIso(date, '00:00');
  const to = new Date(new Date(from).getTime() + (num(a.days, 1)!) * 864e5).toISOString();
  let q = admin().from('events').select('id,title_en,title_ar,category,venue_name,location,starts_at,ends_at,gates_open_at,is_free,price_min_qar,price_max_qar,ticket_url,nearest_metro,parking_note,source_name,source_url')
    .eq('status', 'published').lt('starts_at', to).or(`ends_at.gte.${from},starts_at.gte.${from}`).order('starts_at').limit(8);
  if (a.category) q = q.eq('category', str(a.category));
  if (a.query) q = q.ilike('title_en', `%${str(a.query)}%`);
  const { data, error } = await q;
  if (error) throw error;
  if (!data?.length) return { events: [], note: 'No verified events found. You may search the web, and must label results as from the web.' };
  const e = data[0];
  ctx.cards.push({ type: 'checks', title: e.title_en, source: `Event: ${e.source_name}`, rows: [
    { key: 'when', label: 'When', value: dohaClock(e.starts_at), note: e.gates_open_at ? `Gates open ${dohaClock(e.gates_open_at)} · official` : 'Official source', status: 'good', kind: 'verified', icon: 'cal' },
    { key: 'tickets', label: 'Tickets', value: e.is_free ? 'Free entry' : `QAR ${e.price_min_qar}${e.price_max_qar && e.price_max_qar !== e.price_min_qar ? `–${e.price_max_qar}` : ''}`, note: e.ticket_url ? 'Get tickets link' : '', status: 'good', kind: 'verified', icon: 'ticket' },
    ...(e.nearest_metro ? [{ key: 'metro', label: 'By Metro', value: e.nearest_metro, note: 'Check Karwa app for last train', status: 'good' as const, kind: 'verified' as const, icon: 'train' as const }] : []),
    ...(e.parking_note ? [{ key: 'parking', label: 'Parking', value: e.parking_note, status: 'warn' as const, kind: 'verified' as const, icon: 'car' as const }] : []),
  ], actions: [ ...(e.ticket_url ? [{ label: 'Get tickets', url: e.ticket_url }] : []), { label: 'Source', url: e.source_url } ] });
  ctx.liveChecks++;
  return { events: data.map((x) => ({ id: x.id, title: x.title_en, category: x.category, venue: x.venue_name, starts_at: x.starts_at, starts_local: dohaClock(x.starts_at), ends_at: x.ends_at, free: x.is_free, price_min_qar: x.price_min_qar, metro: x.nearest_metro, parking: x.parking_note, location: x.location })) };
}

async function searchOffers(a: Record<string, unknown>, ctx: ToolCtx) {
  let q = admin().from('offers').select('id,title,merchant_name,category,discount_text,ends_at,url,source_type').eq('status', 'published').gt('ends_at', new Date().toISOString()).order('ends_at').limit(6);
  if (a.category) q = q.eq('category', str(a.category));
  if (a.query) q = q.or(`title.ilike.%${str(a.query).replace(/[%,()]/g, '')}%,merchant_name.ilike.%${str(a.query).replace(/[%,()]/g, '')}%`);
  const { data, error } = await q;
  if (error) throw error;
  if (data?.length) {
    ctx.cards.push({ type: 'checks', title: 'Deals right now', source: 'Offers: verified by our team', rows: data.slice(0, 4).map((o) => ({
      key: o.id, label: o.source_type === 'partner' ? 'Partner' : 'Verified', value: `${o.merchant_name}: ${o.discount_text ?? o.title}`, note: `Ends ${new Date(o.ends_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'Asia/Qatar' })}`, status: 'good', kind: 'verified', icon: 'tag',
    })), actions: data.filter((o) => o.url).slice(0, 2).map((o) => ({ label: o.merchant_name, url: o.url! })) });
  }
  return { offers: data ?? [], note: data?.length ? undefined : 'No verified offers. You may search the web and must label them "from the web".' };
}

async function searchFlights(a: Record<string, unknown>, ctx: ToolCtx) {
  const origin = toIata(str(a.from, 'DOH')) ?? 'DOH';
  const dest = toIata(str(a.to));
  if (!dest) return { error: 'unknown_destination', hint: 'Ask which city or airport.' };
  const month = /^\d{4}-\d{2}$/.test(str(a.month)) ? str(a.month) : new Date().toISOString().slice(0, 7);
  const fares = await cheapestFares({ origin, destination: dest, month, direct: a.direct_only === true, limit: 10 });
  ctx.liveChecks++;
  if (!fares.length) return { fares: [], note: 'No recent fares found for that month.' };
  const cheapest = fares[0];
  const fastest = [...fares].sort((x, y) => (x.durationMin ?? 9e9) - (y.durationMin ?? 9e9))[0];
  const fmtDur = (m?: number) => (m ? `${Math.floor(m / 60)}h ${m % 60}m` : '');
  const day = (iso: string) => new Date(iso).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'Asia/Qatar' });
  ctx.cards.push({ type: 'checks', title: `${origin} → ${dest} · ${month}`, source: 'Fares: Aviasales partner · recent prices, can change · book on partner site', rows: [
    { key: 'cheap', label: 'Cheapest', value: `From QAR ${cheapest.priceQar}`, note: `${cheapest.airline} · ${cheapest.transfers ? `${cheapest.transfers} stop` : 'direct'} · ${day(cheapest.departAt)} ${fmtDur(cheapest.durationMin)}`, status: 'good', kind: 'estimate', icon: 'plane' },
    ...(fastest !== cheapest ? [{ key: 'fast', label: 'Fastest', value: `QAR ${fastest.priceQar}`, note: `${fastest.airline} · ${fmtDur(fastest.durationMin)} · ${day(fastest.departAt)}`, status: 'good' as const, kind: 'estimate' as const, icon: 'clock' as const }] : []),
    { key: 'bags', label: 'Baggage', value: 'Check on partner', note: 'Fares may not include checked bags', status: 'warn', kind: 'estimate', icon: 'bag' },
  ], actions: [{ label: 'See on partner site', url: cheapest.bookingUrl }] });
  return { fares: fares.slice(0, 5).map((f) => ({ airline: f.airline, price_qar: f.priceQar, depart: f.departAt, stops: f.transfers, duration_min: f.durationMin })), currency: 'QAR', note: 'Recent cached fares; final price on partner site.' };
}

async function createFareAlert(a: Record<string, unknown>, ctx: ToolCtx) {
  const dest = toIata(str(a.to));
  if (!dest) return { error: 'unknown_destination' };
  const { count } = await admin().from('fare_alerts').select('id', { count: 'exact', head: true }).eq('user_id', ctx.userId).eq('active', true);
  if ((count ?? 0) >= 5) return { error: 'too_many_alerts', hint: 'Max 5 active alerts.' };
  const { error } = await admin().from('fare_alerts').insert({ user_id: ctx.userId, origin: 'DOH', destination: dest, depart_month: str(a.month), max_price_qar: Math.round(num(a.max_price_qar)!) });
  if (error) throw error;
  ctx.cards.push({ type: 'checks', title: 'Fare alert on', source: 'Checked daily at 8 AM', rows: [{ key: 'alert', label: 'Alert', value: `DOH → ${dest} under QAR ${Math.round(num(a.max_price_qar)!)}`, note: str(a.month), status: 'good', kind: 'verified', icon: 'bell' }] });
  return { ok: true };
}

async function makePlan(a: Record<string, unknown>, ctx: ToolCtx) {
  const date = str(a.date);
  const startAt = dohaToIso(date, str(a.start_time, '16:00'));
  const raw = Array.isArray(a.stops) ? (a.stops as Record<string, unknown>[]).slice(0, 8) : [];
  const stops: StopInput[] = [];
  for (const s of raw) {
    let lat = num(s.lat), lng = num(s.lng), category = str(s.category) || undefined, cost = num(s.est_cost_qar_pp);
    const gid = str(s.google_place_id) || undefined;
    if (gid && (lat === undefined || lng === undefined)) {
      const p = await placeDetails(gid, ctx.lang);
      if (p?.location) { lat = p.location.latitude; lng = p.location.longitude; category ??= categoryOf(p); cost ??= costPp(p); }
    }
    if (lat === undefined || lng === undefined || !inQatar({ lat, lng })) continue;
    stops.push({ name: str(s.name), lat, lng, googlePlaceId: gid, eventId: str(s.event_id) || undefined, category, indoor: category ? INDOOR.has(category) : false,
      visitMin: Math.min(Math.max(num(s.visit_minutes, 60)!, 15), 300), fixedStart: s.fixed_start_time ? dohaToIso(date, str(s.fixed_start_time)) : undefined, estCostQarPp: cost });
  }
  if (!stops.length) return { error: 'no_valid_stops', hint: 'Use search_places first and pass google_place_id.' };
  const origin = ctx.location ?? { lat: 25.2854, lng: 51.531 };
  const draft: PlanDraft = { title: str(a.title, 'My plan'), date, startAt, origin, partySize: num(a.party_size, 1)!, budgetQarPp: num(a.budget_qar_pp), transport: (str(a.transport, 'car') as PlanDraft['transport']), stops };
  const facts = liveFacts(ctx.lang);
  const report = await verifyPlan(draft, facts);
  ctx.liveChecks += facts.log.length;

  const db = admin();
  const { data: plan, error } = await db.from('plans').insert({
    user_id: ctx.userId, title: draft.title, plan_date: date, status: report.ok ? 'verified' : 'needs_review', party_size: draft.partySize,
    budget_qar_pp: draft.budgetQarPp, transport: draft.transport, verification: report, verify_rounds: report.rounds,
  }).select('id').single();
  if (error) throw error;
  const { error: e2 } = await db.from('plan_stops').insert(report.stops.map((s) => ({
    plan_id: plan.id, seq: s.seq, google_place_id: s.googlePlaceId, event_id: s.eventId, name: s.name, lat: s.lat, lng: s.lng, indoor: !!s.indoor,
    planned_start: s.plannedStart, planned_end: s.plannedEnd, leave_by: s.leaveBy, travel_min_from_prev: s.travelMinFromPrev, est_cost_qar_pp: s.estCostQarPp, checks: s.checks,
  })));
  if (e2) throw e2;
  ctx.cards.push({ type: 'plan', planId: plan.id, title: draft.title, status: report.ok ? 'verified' : 'needs_review', rounds: report.rounds,
    stops: report.stops.map((s) => ({ name: s.name, time: dohaClock(s.plannedStart), checks: s.checks })), summary: summaryChecks(report, draft.budgetQarPp), fixes: report.fixes, issues: report.issues.map((i) => i.message) });
  return { plan_id: plan.id, verified: report.ok, rounds: report.rounds, fixes: report.fixes, issues: report.issues.map((i) => i.message), stops: report.stops.map((s) => ({ name: s.name, start: dohaClock(s.plannedStart), end: dohaClock(s.plannedEnd), leave_by: s.leaveBy ? dohaClock(s.leaveBy) : undefined })), total_cost_qar_pp: report.totals.costQarPp, note: 'Tell the user it is checked and ask them to review and approve it in the card.' };
}
