import type { Check, LatLng, PlanDraft, StopInput } from '../planner/types.ts';
import { categoryOf, computeRoute, costPp, hourlyWeather, INDOOR, photoUri, placeDetails, textSearch, weatherAt } from '../providers/google.ts';
import { cheapestFares, toIata } from '../providers/flights.ts';
import { liveFacts } from '../providers/facts.ts';
import { verifyPlan, summaryChecks } from '../planner/verify.ts';
import { decodePolyline, inQatar, thin, distanceM } from '../planner/geo.ts';
import { dohaClock, dohaToIso } from '../planner/time.ts';
import { sql } from '../db.ts';
import { tavilySearch } from '../providers/websearch.ts';
import { cached, rateLimit } from '../http.ts';
import { stopToRow } from '../tripdb.ts';

export type Card =
  | { type: 'checks'; title: string; rows: Check[]; source: string; actions?: { label: string; url: string }[] }
  | { type: 'places'; items: { placeId: string; name: string; category: string; rating?: number; ratingCount?: number; costQarPp?: number; openNow?: boolean; photoUrl?: string | null; photoBy?: string; mapsUrl?: string }[] }
  | { type: 'map'; from: string; to: string; minutes: number; km: number; traffic: string; points: LatLng[]; live?: boolean }
  | { type: 'plan'; planId: string; title: string; status: string; stops: { name: string; time: string; checks: Check[] }[]; summary: Check[]; fixes: string[]; issues: string[]; rounds: number };

export interface ToolCtx { userId: string; lang: string; location?: LatLng; cards: Card[]; liveChecks: number; sources?: { title: string; uri: string }[] }

const num = (v: unknown, d?: number) => (typeof v === 'number' ? v : typeof v === 'string' && v !== '' && !Number.isNaN(Number(v)) ? Number(v) : d);
const str = (v: unknown, d = '') => (typeof v === 'string' ? v : d);

export { DECLS } from './decls.ts';

export async function runTool(name: string, args: Record<string, unknown>, ctx: ToolCtx): Promise<Record<string, unknown>> {
  switch (name) {
    case 'web_search': return webSearch(args, ctx);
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
  return { from: near ? (near === ctx.location ? 'user live location' : 'given point') : 'no location (distances unknown)', places: top.map((p) => ({ place_id: p.id, name: p.displayName?.text, category: categoryOf(p), rating: p.rating, reviews: p.userRatingCount, lat: p.location?.latitude, lng: p.location?.longitude, cost_qar_pp: costPp(p), open_now: p.currentOpeningHours?.openNow, distance_km: near && p.location ? Math.round(distanceM(near, { lat: p.location.latitude, lng: p.location.longitude }) / 100) / 10 : undefined })) };
}

async function getWeather(a: Record<string, unknown>, ctx: ToolCtx) {
  const at = { lat: num(a.lat)!, lng: num(a.lng)! };
  const time = str(a.time_iso) || new Date().toISOString();
  const hours = await hourlyWeather(at, 72);
  ctx.liveChecks++;
  const w = weatherAt(hours, time);
  if (!w) return { error: 'no_forecast' };
  const hot = w.feelsLikeC >= 38;
  ctx.cards.push({ type: 'checks', title: `${str(a.place_name) || 'Weather'} · ${dohaClock(time)}`, source: w.source ?? 'Live forecast', rows: [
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
  ctx.cards.push({ type: 'map', from: str(a.from_name, 'You'), to: str(a.to_name), minutes: r.minutes, km: r.distanceKm, traffic: r.trafficLevel, points, live: !r.estimate });
  return { minutes: r.minutes, minutes_without_traffic: r.staticMinutes, distance_km: r.distanceKm, traffic: r.trafficLevel, ...(r.estimate ? { note: 'Estimate from distance and usual Doha rush hours (no live traffic feed). Say "about".' } : {}) };
}

async function listEvents(a: Record<string, unknown>, ctx: ToolCtx) {
  const today = new Date(Date.now() + 3 * 3600e3).toISOString().slice(0, 10);
  const date = str(a.date) || today;
  const from = dohaToIso(date, '00:00');
  const to = new Date(new Date(from).getTime() + (num(a.days, 1)!) * 864e5).toISOString();
  const cat = a.category ? str(a.category) : null;
  const like = a.query ? `%${str(a.query).replace(/[%_\\]/g, '')}%` : null;
  const data = await sql`select id, title_en, title_ar, category, venue_name, st_y(location::geometry) as lat, st_x(location::geometry) as lng,
      starts_at, ends_at, gates_open_at, is_free, price_min_qar, price_max_qar, ticket_url, nearest_metro, parking_note, source_name, source_url
    from events where status = 'published' and starts_at < ${to} and (ends_at >= ${from} or starts_at >= ${from})
      ${cat ? sql`and category = ${cat}` : sql``} ${like ? sql`and title_en ilike ${like}` : sql``}
    order by starts_at limit 8`;
  if (!data?.length) return { events: [], note: 'No verified events found. You may search the web, and must label results as from the web.' };
  const e = data[0];
  ctx.cards.push({ type: 'checks', title: e.title_en, source: `Event: ${e.source_name}`, rows: [
    { key: 'when', label: 'When', value: dohaClock(e.starts_at), note: e.gates_open_at ? `Gates open ${dohaClock(e.gates_open_at)} · official` : 'Official source', status: 'good', kind: 'verified', icon: 'cal' },
    { key: 'tickets', label: 'Tickets', value: e.is_free ? 'Free entry' : `QAR ${e.price_min_qar}${e.price_max_qar && e.price_max_qar !== e.price_min_qar ? `–${e.price_max_qar}` : ''}`, note: e.ticket_url ? 'Get tickets link' : '', status: 'good', kind: 'verified', icon: 'ticket' },
    ...(e.nearest_metro ? [{ key: 'metro', label: 'By Metro', value: e.nearest_metro, note: 'Check Karwa app for last train', status: 'good' as const, kind: 'verified' as const, icon: 'train' as const }] : []),
    ...(e.parking_note ? [{ key: 'parking', label: 'Parking', value: e.parking_note, status: 'warn' as const, kind: 'verified' as const, icon: 'car' as const }] : []),
  ], actions: [ ...(e.ticket_url ? [{ label: 'Get tickets', url: e.ticket_url }] : []), { label: 'Source', url: e.source_url } ] });
  ctx.liveChecks++;
  return { events: data.map((x) => ({ id: x.id, title: x.title_en, category: x.category, venue: x.venue_name, starts_at: x.starts_at, starts_local: dohaClock(x.starts_at), ends_at: x.ends_at, free: x.is_free, price_min_qar: x.price_min_qar, metro: x.nearest_metro, parking: x.parking_note, location: { lat: x.lat, lng: x.lng } })) };
}

async function searchOffers(a: Record<string, unknown>, ctx: ToolCtx) {
  const cat = a.category ? str(a.category) : null;
  const like = a.query ? `%${str(a.query).replace(/[%_\\]/g, '')}%` : null;
  const data = await sql`select id, title, merchant_name, category, discount_text, ends_at, url, source_type from offers
    where status = 'published' and ends_at > now() ${cat ? sql`and category = ${cat}` : sql``}
      ${like ? sql`and (title ilike ${like} or merchant_name ilike ${like})` : sql``}
    order by ends_at limit 6`;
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
  const month = str(a.month);
  const max = Math.round(num(a.max_price_qar) ?? 0);
  if (!/^\d{4}-\d{2}$/.test(month) || max <= 0) return { error: 'need_month_and_price', hint: 'Ask for the travel month and the max price in QAR.' };
  const [{ n }] = await sql`select count(*)::int as n from fare_alerts where user_id = ${ctx.userId} and active`;
  if (n >= 5) return { error: 'too_many_alerts', hint: 'Max 5 active alerts.' };
  await sql`insert into fare_alerts (user_id, origin, destination, depart_month, max_price_qar) values (${ctx.userId}, 'DOH', ${dest}, ${month}, ${max})`;
  ctx.cards.push({ type: 'checks', title: 'Fare alert on', source: 'Checked daily at 8 AM', rows: [{ key: 'alert', label: 'Alert', value: `DOH → ${dest} under QAR ${max}`, note: month, status: 'good', kind: 'verified', icon: 'bell' }] });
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
  // Plans always start from where the user really is (live GPS from the app) or a start point they named. Never a guessed centre.
  const named = num(a.start_lat) !== undefined && num(a.start_lng) !== undefined ? { lat: num(a.start_lat)!, lng: num(a.start_lng)! } : undefined;
  const origin = named && inQatar(named) ? named : ctx.location;
  if (!origin) return { error: 'need_start_location', hint: 'You do not have the user\'s live location. Ask them to turn on location in the app, or ask which area they start from, then call search_places for that area and pass start_lat/start_lng.' };
  const draft: PlanDraft = { title: str(a.title, 'My plan'), date, startAt, origin, partySize: num(a.party_size, 1)!, budgetQarPp: num(a.budget_qar_pp), transport: (str(a.transport, 'car') as PlanDraft['transport']), stops };
  const facts = liveFacts(ctx.lang);
  const report = await verifyPlan(draft, facts);
  ctx.liveChecks += facts.log.length;

  const [plan] = await sql`insert into plans (user_id, title, plan_date, status, party_size, budget_qar_pp, transport, verification, verify_rounds)
    values (${ctx.userId}, ${draft.title}, ${date}, ${report.ok ? 'verified' : 'needs_review'}, ${draft.partySize}, ${draft.budgetQarPp ?? null}, ${draft.transport},
      ${sql.json(report as never)}, ${report.rounds}) returning id`;
  await sql`insert into plan_stops ${sql(report.stops.map((s) => stopToRow(plan.id, s)))}`;
  ctx.cards.push({ type: 'plan', planId: plan.id, title: draft.title, status: report.ok ? 'verified' : 'needs_review', rounds: report.rounds,
    stops: report.stops.map((s) => ({ name: s.name, time: dohaClock(s.plannedStart), checks: s.checks })), summary: summaryChecks(report, draft.budgetQarPp), fixes: report.fixes, issues: report.issues.map((i) => i.message) });
  return { plan_id: plan.id, verified: report.ok, rounds: report.rounds, fixes: report.fixes, issues: report.issues.map((i) => i.message), stops: report.stops.map((s) => ({ name: s.name, start: dohaClock(s.plannedStart), end: dohaClock(s.plannedEnd), leave_by: s.leaveBy ? dohaClock(s.leaveBy) : undefined })), total_cost_qar_pp: report.totals.costQarPp, note: 'Tell the user it is checked and ask them to review and approve it in the card.' };
}

// Live web search inside chat (Tavily). Cached 6 h per query and limited per user to stay inside the free tier.
async function webSearch(args: Record<string, unknown>, ctx: ToolCtx) {
  if (!process.env.TAVILY_API_KEY) return { error: 'web_search_off', hint: 'Web search is not set up; answer from our tools or say you cannot check online right now.' };
  const query = str(args.query).trim().slice(0, 200);
  if (!query) return { error: 'empty_query' };
  const recent = ['day', 'week', 'month'].includes(str(args.recent)) ? (str(args.recent) as 'day' | 'week' | 'month') : undefined;
  const topic = args.news === true ? 'news' as const : 'general' as const;
  try { await rateLimit(ctx.userId, 'websearch', 3600, Number(process.env.WEB_SEARCH_PER_HOUR || 15)); } catch { return { error: 'search_limit', hint: 'Too many web searches this hour; answer with what you have.' }; }
  const results = await cached(`tavily:${topic}:${recent ?? ''}:${query.toLowerCase()}`, 6 * 3600, () => tavilySearch(query, { topic, timeRange: recent, max: 6 }));
  ctx.liveChecks++;
  ctx.sources ??= [];
  for (const r of results.slice(0, 4)) if (!ctx.sources.some((x) => x.uri === r.url)) ctx.sources.push({ title: r.title || new URL(r.url).hostname, uri: r.url });
  return {
    results: results.map((r) => ({ title: r.title, url: r.url, published: r.published, snippet: r.content.slice(0, 500) })),
    note: 'These are from the web. Use only facts that appear here, say "from the web", and do not invent links. The app shows these links as sources.',
  };
}
