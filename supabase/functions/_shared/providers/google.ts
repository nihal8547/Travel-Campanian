// Google Maps Platform: Places API (New), Routes API, Weather API.
// Terms: do not store Google content; only place IDs (forever) and lat/lng (max 30 days).
// Free monthly caps per SKU (2026): Essentials 10k, Pro 5k, Enterprise 1k calls. Field masks keep us in the cheapest SKU.
import { env } from '../env.ts';
import type { LatLng } from '../planner/types.ts';

const key = () => env('GOOGLE_MAPS_API_KEY');
const QATAR_BIAS = { circle: { center: { latitude: 25.2854, longitude: 51.531 }, radius: 50000 } };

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
  try {
    return await g<GPlace>(`https://places.googleapis.com/v1/places/${encodeURIComponent(id)}?languageCode=${lang}&regionCode=QA`, { fieldMask: DETAIL_FIELDS });
  } catch (e) {
    if (String(e).includes(' 404')) return null;
    throw e;
  }
}

/** Cheap refresh of location only (Essentials IDs-only + location) */
export async function placeLocation(id: string): Promise<LatLng | null> {
  const p = await g<GPlace>(`https://places.googleapis.com/v1/places/${encodeURIComponent(id)}`, { fieldMask: 'id,location' }).catch(() => null);
  return p?.location ? { lat: p.location.latitude, lng: p.location.longitude } : null;
}

/** Short-lived photo URL (no API key exposed to the app). Attribution must be shown. */
export async function photoUri(photoName: string, maxWidthPx = 800): Promise<string | null> {
  const r = await g<{ photoUri?: string }>(`https://places.googleapis.com/v1/${photoName}/media?maxWidthPx=${maxWidthPx}&skipHttpRedirect=true`).catch(() => null);
  return r?.photoUri ?? null;
}

export { openForWindow } from '../planner/hours.ts';

export interface Route { minutes: number; staticMinutes: number; distanceKm: number; polyline?: string; trafficLevel: 'clear' | 'moderate' | 'heavy' | 'unknown' }

export async function computeRoute(from: LatLng, to: LatLng, departAt: string, mode: 'DRIVE' | 'TRANSIT' | 'WALK' = 'DRIVE'): Promise<Route> {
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

export interface HourWeather { time: string; tempC: number; feelsLikeC: number; windKph?: number; rainProb?: number; condition?: string }

/** Google Weather API hourly forecast (up to 240 h) */
export async function hourlyWeather(at: LatLng, hours = 48): Promise<HourWeather[]> {
  const u = `https://weather.googleapis.com/v1/forecast/hours:lookup?location.latitude=${at.lat}&location.longitude=${at.lng}&hours=${hours}&pageSize=${hours}`;
  const r = await g<{ forecastHours?: { interval: { startTime: string }; temperature?: { degrees: number }; feelsLikeTemperature?: { degrees: number }; wind?: { speed?: { value: number } }; precipitation?: { probability?: { percent: number } }; weatherCondition?: { description?: { text: string } } }[] }>(u);
  return (r.forecastHours ?? []).map((h) => ({
    time: h.interval.startTime,
    tempC: h.temperature?.degrees ?? NaN,
    feelsLikeC: h.feelsLikeTemperature?.degrees ?? h.temperature?.degrees ?? NaN,
    windKph: h.wind?.speed?.value,
    rainProb: h.precipitation?.probability?.percent,
    condition: h.weatherCondition?.description?.text,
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
