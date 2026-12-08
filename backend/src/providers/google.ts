import { metnoHourly } from './metno.ts';
// Google Maps Platform: Places API (New), Routes API, Weather API.
// Terms: do not store Google content; only place IDs (forever) and lat/lng (max 30 days).
// Free monthly caps per SKU (2026): Essentials 10k, Pro 5k, Enterprise 1k calls. Field masks keep us in the cheapest SKU.
import { env } from '../env.ts';
import type { LatLng } from '../planner/types.ts';

const key = () => env('GOOGLE_MAPS_API_KEY');
const isDummy = () => !process.env.GOOGLE_MAPS_API_KEY || process.env.GOOGLE_MAPS_API_KEY === 'dummy';
const QATAR_BIAS = { circle: { center: { latitude: 25.2854, longitude: 51.531 }, radius: 50000 } };

const DUMMY_PLACES: GPlace[] = [
  { id: 'dummy_souq_waqif', displayName: { text: 'Souq Waqif' }, formattedAddress: 'Souq Waqif, Doha, Qatar', location: { latitude: 25.2867, longitude: 51.5333 }, rating: 4.7, userRatingCount: 42000, primaryType: 'market', types: ['market', 'tourist_attraction'], editorialSummary: { text: 'Traditional Qatari market with spices, textiles, cafes, and falcon shops.' }, goodForChildren: true },
  { id: 'dummy_mia', displayName: { text: 'Museum of Islamic Art' }, formattedAddress: 'Corniche Promenade, Doha, Qatar', location: { latitude: 25.2954, longitude: 51.5393 }, rating: 4.8, userRatingCount: 28000, primaryType: 'museum', types: ['museum', 'tourist_attraction'], editorialSummary: { text: 'Iconic I. M. Pei-designed museum showcasing 1,400 years of Islamic art.' }, goodForChildren: true, accessibilityOptions: { wheelchairAccessibleEntrance: true } },
  { id: 'dummy_katara', displayName: { text: 'Katara Cultural Village' }, formattedAddress: 'Katara, Doha, Qatar', location: { latitude: 25.3601, longitude: 51.5262 }, rating: 4.7, userRatingCount: 31000, primaryType: 'tourist_attraction', types: ['tourist_attraction', 'beach', 'art_gallery'], editorialSummary: { text: 'Waterfront cultural hub with amphitheatre, galleries, beach, and dining.' }, goodForChildren: true },
  { id: 'dummy_pearl', displayName: { text: 'The Pearl-Qatar' }, formattedAddress: 'The Pearl Island, Doha, Qatar', location: { latitude: 25.3694, longitude: 51.5517 }, rating: 4.7, userRatingCount: 25000, primaryType: 'tourist_attraction', types: ['tourist_attraction', 'restaurant', 'shopping_mall'], editorialSummary: { text: 'Man-made island with marinas, Qanat Quartier canals, and waterfront cafes.' }, goodForChildren: true },
  { id: 'dummy_nmoq', displayName: { text: 'National Museum of Qatar' }, formattedAddress: 'Museum Park St, Doha, Qatar', location: { latitude: 25.2877, longitude: 51.5477 }, rating: 4.8, userRatingCount: 19500, primaryType: 'museum', types: ['museum', 'tourist_attraction'], editorialSummary: { text: 'Desert-rose inspired museum telling the story of Qatar.' }, goodForChildren: true, accessibilityOptions: { wheelchairAccessibleEntrance: true } },
  { id: 'dummy_msheireb', displayName: { text: 'Msheireb Downtown Doha' }, formattedAddress: 'Msheireb, Doha, Qatar', location: { latitude: 25.2859, longitude: 51.5267 }, rating: 4.7, userRatingCount: 14000, primaryType: 'tourist_attraction', types: ['tourist_attraction', 'cafe', 'museum'], editorialSummary: { text: 'Sustainable walkable downtown with heritage museums, tram, and specialty coffee.' }, goodForChildren: true },
  { id: 'dummy_aspire', displayName: { text: 'Aspire Park' }, formattedAddress: 'Al Waab, Doha, Qatar', location: { latitude: 25.2636, longitude: 51.4426 }, rating: 4.7, userRatingCount: 22000, primaryType: 'park', types: ['park', 'tourist_attraction'], editorialSummary: { text: 'Expansive green park with lake, walking tracks, and views of Torch Doha.' }, goodForChildren: true },
  { id: 'dummy_villaggio', displayName: { text: 'Villaggio Mall' }, formattedAddress: 'Al Waab St, Doha, Qatar', location: { latitude: 25.2606, longitude: 51.4437 }, rating: 4.6, userRatingCount: 48000, primaryType: 'shopping_mall', types: ['shopping_mall', 'amusement_center'], editorialSummary: { text: 'Venetian-themed mall with indoor canal, gondola rides, and Gondolania.' }, goodForChildren: true },
  { id: 'dummy_corniche', displayName: { text: 'Doha Corniche' }, formattedAddress: 'Corniche St, Doha, Qatar', location: { latitude: 25.3025, longitude: 51.5315 }, rating: 4.7, userRatingCount: 35000, primaryType: 'park', types: ['park', 'tourist_attraction'], editorialSummary: { text: 'Scenic waterfront promenade overlooking Doha Bay and West Bay skyline.' }, goodForChildren: true },
  { id: 'dummy_lusail', displayName: { text: 'Lusail Marina Promenade' }, formattedAddress: 'Lusail, Qatar', location: { latitude: 25.4184, longitude: 51.5293 }, rating: 4.7, userRatingCount: 12000, primaryType: 'park', types: ['park', 'tourist_attraction', 'cafe'], editorialSummary: { text: 'Modern waterfront walkway with food trucks, fountains, and marina views.' }, goodForChildren: true },
  { id: 'dummy_karaki', displayName: { text: 'Karak & Chai House' }, formattedAddress: 'Souq Waqif, Doha, Qatar', location: { latitude: 25.2869, longitude: 51.5328 }, rating: 4.6, userRatingCount: 3200, primaryType: 'cafe', types: ['cafe', 'restaurant'], editorialSummary: { text: 'Popular spot for cardamom karak tea and traditional Qatari snacks.' }, priceRange: { startPrice: { units: '15', currencyCode: 'QAR' }, endPrice: { units: '40' } } },
  { id: 'dummy_damasca', displayName: { text: 'Damasca One' }, formattedAddress: 'Souq Waqif, Doha, Qatar', location: { latitude: 25.2864, longitude: 51.5338 }, rating: 4.5, userRatingCount: 6100, primaryType: 'restaurant', types: ['restaurant', 'food'], editorialSummary: { text: 'Lively Levantine dining with terrace seating in the heart of Souq Waqif.' }, priceRange: { startPrice: { units: '80', currencyCode: 'QAR' }, endPrice: { units: '160' } } },
];

async function g<T>(url: string, init: RequestInit & { fieldMask?: string } = {}): Promise<T> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json', 'X-Goog-Api-Key': key() };
  if (init.fieldMask) headers['X-Goog-FieldMask'] = init.fieldMask;
  const res = await fetch(url, { ...init, headers: { ...headers, ...(init.headers as Record<string, string> ?? {}) } });
  if (!res.ok) throw new Error(`google ${new URL(url).host} ${res.status}`);
  return res.json() as Promise<T>;
}

export interface GPlace {
  id: string;
  displayName?: { text: string; languageCode?: string };
  formattedAddress?: string;
  location?: { latitude: number; longitude: number };
  rating?: number;
  userRatingCount?: number;
  priceLevel?: string;
  priceRange?: { startPrice?: { units?: string; currencyCode?: string }; endPrice?: { units?: string } };
  primaryType?: string;
  types?: string[];
  googleMapsUri?: string;
  currentOpeningHours?: { openNow?: boolean; periods?: GPeriod[]; weekdayDescriptions?: string[] };
  regularOpeningHours?: { periods?: GPeriod[]; weekdayDescriptions?: string[] };
  photos?: { name: string; authorAttributions?: { displayName: string; uri: string }[] }[];
  editorialSummary?: { text: string };
  goodForChildren?: boolean;
  accessibilityOptions?: { wheelchairAccessibleEntrance?: boolean };
}
import type { GPeriod } from '../planner/hours.ts';
export type { GPeriod };

const LIST_FIELDS = 'places.id,places.displayName,places.location,places.rating,places.userRatingCount,places.priceRange,places.primaryType,places.currentOpeningHours.openNow,places.photos';
const DETAIL_FIELDS = 'id,displayName,formattedAddress,location,rating,userRatingCount,priceRange,primaryType,types,googleMapsUri,currentOpeningHours,regularOpeningHours,photos,editorialSummary,goodForChildren,accessibilityOptions';

export async function textSearch(query: string, opts: { near?: LatLng; radiusM?: number; openNow?: boolean; minRating?: number; lang?: string; max?: number } = {}): Promise<GPlace[]> {
  if (isDummy()) {
    const q = query.toLowerCase();
    const matched = DUMMY_PLACES.filter((p) =>
      (p.displayName?.text ?? '').toLowerCase().includes(q) ||
      (p.primaryType ?? '').toLowerCase().includes(q) ||
      (p.types ?? []).some((t) => q.includes(t.replace('_', ' '))) ||
      (p.editorialSummary?.text ?? '').toLowerCase().includes(q)
    );
    return (matched.length ? matched : DUMMY_PLACES).slice(0, opts.max ?? 8);
  }
  const body: Record<string, unknown> = {
    textQuery: query.includes('Qatar') || query.includes('Doha') ? query : `${query} in Qatar`,
    languageCode: opts.lang ?? 'en',
    regionCode: 'QA',
    pageSize: Math.min(opts.max ?? 8, 20),
    locationBias: opts.near ? { circle: { center: { latitude: opts.near.lat, longitude: opts.near.lng }, radius: opts.radiusM ?? 15000 } } : QATAR_BIAS,
  };
  if (opts.openNow) body.openNow = true;
  if (opts.minRating) body.minRating = opts.minRating;
  const r = await g<{ places?: GPlace[] }>('https://places.googleapis.com/v1/places:searchText', { method: 'POST', body: JSON.stringify(body), fieldMask: LIST_FIELDS });
  return r.places ?? [];
}

export async function placeDetails(id: string, lang = 'en'): Promise<GPlace | null> {
  if (isDummy()) return DUMMY_PLACES.find((p) => p.id === id) ?? DUMMY_PLACES[0];
  try {
    return await g<GPlace>(`https://places.googleapis.com/v1/places/${encodeURIComponent(id)}?languageCode=${lang}&regionCode=QA`, { fieldMask: DETAIL_FIELDS });
  } catch (e) {
    if (String(e).includes(' 404')) return null;
    throw e;
  }
}

/** Cheap refresh of location only (Essentials IDs-only + location) */
export async function placeLocation(id: string): Promise<LatLng | null> {
  if (isDummy()) {
    const p = DUMMY_PLACES.find((x) => x.id === id);
    return p?.location ? { lat: p.location.latitude, lng: p.location.longitude } : { lat: 25.2854, lng: 51.531 };
  }
  const p = await g<GPlace>(`https://places.googleapis.com/v1/places/${encodeURIComponent(id)}`, { fieldMask: 'id,location' }).catch(() => null);
  return p?.location ? { lat: p.location.latitude, lng: p.location.longitude } : null;
}

/** Short-lived photo URL (no API key exposed to the app). Attribution must be shown. */
export async function photoUri(photoName: string, maxWidthPx = 800): Promise<string | null> {
  if (isDummy()) return null;
  const r = await g<{ photoUri?: string }>(`https://places.googleapis.com/v1/${photoName}/media?maxWidthPx=${maxWidthPx}&skipHttpRedirect=true`).catch(() => null);
  return r?.photoUri ?? null;
}

export { openForWindow } from '../planner/hours.ts';

export interface Route { minutes: number; staticMinutes: number; distanceKm: number; polyline?: string; trafficLevel: 'clear' | 'moderate' | 'heavy' | 'unknown'; estimate?: boolean }

/** Typical Doha traffic by clock (Sun-Thu rush 6:30-8:30, 12:30-14:30, 16:30-19:30; Fri/Sat evenings busy). */
export function dohaRush(iso: string): 'clear' | 'moderate' | 'heavy' {
  const d = new Date(new Date(iso).getTime() + 3 * 3600e3);
  const h = d.getUTCHours() + d.getUTCMinutes() / 60;
  const day = d.getUTCDay(); // 5 Fri, 6 Sat
  if (day === 5 || day === 6) return h >= 17 && h < 23 ? 'moderate' : 'clear';
  if ((h >= 6.5 && h < 8.5) || (h >= 16.5 && h < 19.5)) return 'heavy';
  if ((h >= 12.5 && h < 14.5) || (h >= 19.5 && h < 22)) return 'moderate';
  return 'clear';
}

export async function computeRoute(from: LatLng, to: LatLng, departAt: string, mode: 'DRIVE' | 'TRANSIT' | 'WALK' = 'DRIVE'): Promise<Route> {
  if (isDummy()) {
    const R = 6371;
    const dLat = ((to.lat - from.lat) * Math.PI) / 180;
    const dLon = ((to.lng - from.lng) * Math.PI) / 180;
    const a = Math.sin(dLat / 2) ** 2 + Math.cos((from.lat * Math.PI) / 180) * Math.cos((to.lat * Math.PI) / 180) * Math.sin(dLon / 2) ** 2;
    const distanceKm = Math.round(R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)) * 10) / 10;
    // No live traffic without a Google key: road distance ~1.3x straight line, slower in Doha rush hours (estimate only)
    const rush = dohaRush(departAt);
    const speedKmh = mode === 'WALK' ? 5 : mode === 'TRANSIT' ? 25 : rush === 'heavy' ? 28 : rush === 'moderate' ? 36 : 45;
    const road = distanceKm * 1.3;
    const minutes = Math.max(3, Math.round((road / speedKmh) * 60));
    const staticMinutes = Math.max(3, Math.round((road / (mode === 'DRIVE' ? 45 : speedKmh)) * 60));
    return { minutes, staticMinutes, distanceKm: Math.round(road * 10) / 10, trafficLevel: mode === 'DRIVE' ? rush : 'unknown', estimate: true };
  }
  const body: Record<string, unknown> = {
    origin: { location: { latLng: { latitude: from.lat, longitude: from.lng } } },
    destination: { location: { latLng: { latitude: to.lat, longitude: to.lng } } },
    travelMode: mode,
    languageCode: 'en',
    regionCode: 'QA',
  };
  const future = new Date(departAt) > new Date(Date.now() + 60000);
  if (mode === 'DRIVE') { body.routingPreference = 'TRAFFIC_AWARE'; if (future) body.departureTime = departAt; }
  if (mode === 'TRANSIT' && future) body.departureTime = departAt;
  const r = await g<{ routes?: { duration: string; staticDuration?: string; distanceMeters: number; polyline?: { encodedPolyline: string } }[] }>(
    'https://routes.googleapis.com/directions/v2:computeRoutes',
    { method: 'POST', body: JSON.stringify(body), fieldMask: 'routes.duration,routes.staticDuration,routes.distanceMeters,routes.polyline.encodedPolyline' },
  );
  const rt = r.routes?.[0];
  if (!rt) throw new Error('no_route');
  const minutes = Math.round(parseInt(rt.duration) / 60);
  const staticMinutes = rt.staticDuration ? Math.round(parseInt(rt.staticDuration) / 60) : minutes;
  const ratio = staticMinutes ? minutes / staticMinutes : 1;
  const trafficLevel = mode !== 'DRIVE' ? 'unknown' : ratio < 1.15 ? 'clear' : ratio < 1.4 ? 'moderate' : 'heavy';
  return { minutes, staticMinutes, distanceKm: Math.round(rt.distanceMeters / 100) / 10, polyline: rt.polyline?.encodedPolyline, trafficLevel };
}

export interface HourWeather { time: string; tempC: number; feelsLikeC: number; windKph?: number; rainProb?: number; condition?: string; source?: string }

/** Google Weather API hourly forecast (up to 240 h) */
export async function hourlyWeather(at: LatLng, hours = 48): Promise<HourWeather[]> {
  // No Google key (or Google fails): real live forecast from MET Norway instead of made-up numbers
  if (isDummy()) return metnoHourly(at, hours);
  try { return await googleHourly(at, hours); } catch { return metnoHourly(at, hours); }
}

async function googleHourly(at: LatLng, hours: number): Promise<HourWeather[]> {
  const u = `https://weather.googleapis.com/v1/forecast/hours:lookup?location.latitude=${at.lat}&location.longitude=${at.lng}&hours=${hours}&pageSize=${hours}`;
  const r = await g<{ forecastHours?: { interval: { startTime: string }; temperature?: { degrees: number }; feelsLikeTemperature?: { degrees: number }; wind?: { speed?: { value: number } }; precipitation?: { probability?: { percent: number } }; weatherCondition?: { description?: { text: string } } }[] }>(u);
  return (r.forecastHours ?? []).map((h) => ({
    time: h.interval.startTime,
    tempC: h.temperature?.degrees ?? NaN,
    feelsLikeC: h.feelsLikeTemperature?.degrees ?? h.temperature?.degrees ?? NaN,
    windKph: h.wind?.speed?.value,
    rainProb: h.precipitation?.probability?.percent,
    condition: h.weatherCondition?.description?.text,
    source: 'Google Weather',
  }));
}

export function weatherAt(hours: HourWeather[], iso: string): HourWeather | undefined {
  const t = new Date(iso).getTime();
  return hours.reduce<HourWeather | undefined>((best, h) => (!best || Math.abs(new Date(h.time).getTime() - t) < Math.abs(new Date(best.time).getTime() - t) ? h : best), undefined);
}

/** Map Google primary types to our categories */
export function categoryOf(p: GPlace): string {
  const t = [p.primaryType, ...(p.types ?? [])].join(' ');
  if (/beach/.test(t)) return 'beach';
  if (/museum|art_gallery/.test(t)) return 'museum';
  if (/shopping_mall/.test(t)) return 'mall';
  if (/market/.test(t)) return 'souq';
  if (/cafe|coffee|bakery/.test(t)) return 'cafe';
  if (/restaurant|food|meal/.test(t)) return 'food';
  if (/park|garden/.test(t)) return 'park';
  if (/mosque/.test(t)) return 'mosque';
  if (/amusement|aquarium|zoo|tourist_attraction/.test(t)) return 'attraction';
  if (/stadium|sports|gym/.test(t)) return 'sport';
  return 'other';
}

export const INDOOR = new Set(['museum', 'mall', 'cafe', 'food', 'mosque']);

/** Price per person in QAR from Google priceRange or level */
export function costPp(p: GPlace): number | undefined {
  const start = Number(p.priceRange?.startPrice?.units);
  const end = Number(p.priceRange?.endPrice?.units);
  if (start && end) return Math.round((start + end) / 2);
  if (start) return start;
  return undefined;
}
