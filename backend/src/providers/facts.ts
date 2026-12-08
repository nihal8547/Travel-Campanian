// Live FactsProvider for the planner, backed by Google Places, Routes and Weather.
import type { FactsProvider, LatLng, StopFacts, StopInput } from '../planner/types.ts';
import { computeRoute, costPp, hourlyWeather, INDOOR, categoryOf, openForWindow, placeDetails, textSearch, weatherAt, type HourWeather } from './google.ts';
import { distanceM } from '../planner/geo.ts';

export function liveFacts(lang = 'en'): FactsProvider & { log: string[] } {
  const weatherCache = new Map<string, HourWeather[]>(); // in-request only
  const log: string[] = [];
  const wx = async (p: LatLng) => {
    const k = `${p.lat.toFixed(1)},${p.lng.toFixed(1)}`;
    if (!weatherCache.has(k)) weatherCache.set(k, await hourlyWeather(p, 72).catch(() => []));
    return weatherCache.get(k)!;
  };
  return {
    log,
    async travelMinutes(from, to, departAt, mode) {
      if (distanceM(from, to) < 150) return { minutes: 0, trafficLevel: 'clear', distanceKm: 0 };
      const m = mode === 'metro' ? 'TRANSIT' : mode === 'walk' ? 'WALK' : 'DRIVE';
      try {
        const r = await computeRoute(from, to, departAt, m);
        log.push('route');
        return { minutes: r.minutes, trafficLevel: r.trafficLevel, distanceKm: r.distanceKm };
      } catch {
        // Transit coverage in Qatar is not guaranteed on Google; fall back to a driving estimate
        const km = distanceM(from, to) / 1000;
        return { minutes: Math.round(km * 1.6 + 5), trafficLevel: 'unknown', distanceKm: Math.round(km * 10) / 10 };
      }
    },
    async stopFacts(stop: StopInput, start, end): Promise<StopFacts> {
      const facts: StopFacts = { exists: true, openForWindow: null };
      if (stop.googlePlaceId) {
        const p = await placeDetails(stop.googlePlaceId, lang);
        log.push('place');
        if (!p) return { exists: false, openForWindow: null };
        const h = openForWindow(p, start, end);
        facts.openForWindow = h.open;
        facts.closesAt = h.closesAt;
        facts.rating = p.rating;
        facts.ratingCount = p.userRatingCount;
        facts.priceLevelQarPp = costPp(p);
      }
      if (!stop.eventId) {
        const w = weatherAt(await wx(stop), start);
        if (w && !Number.isNaN(w.feelsLikeC)) { Object.assign(facts, { tempC: w.tempC, feelsLikeC: w.feelsLikeC, windKph: w.windKph, rainProb: w.rainProb }); log.push('weather'); }
      }
      return facts;
    },
    async alternatives(stop, reason, around) {
      const cat = stop.category ?? 'other';
      const q = reason === 'heat' ? `indoor ${cat === 'beach' || cat === 'park' ? 'attraction' : cat}` : reason === 'budget' ? `affordable ${cat}` : `${cat === 'food' && stop.name ? 'restaurant' : cat}`;
      const found = await textSearch(q, { near: around, radiusM: 8000, minRating: 4.2, lang, max: 6 }).catch(() => []);
      log.push('search');
      return found
        .filter((p) => p.location && p.id !== stop.googlePlaceId && (p.userRatingCount ?? 0) >= 100)
        .filter((p) => reason !== 'heat' || INDOOR.has(categoryOf(p)))
        .map((p) => ({
          name: p.displayName?.text ?? 'Place', lat: p.location!.latitude, lng: p.location!.longitude, googlePlaceId: p.id,
          category: categoryOf(p), indoor: INDOOR.has(categoryOf(p)), visitMin: stop.visitMin, estCostQarPp: costPp(p) ?? stop.estCostQarPp,
        }))
        .sort((a, b) => distanceM(around, a) - distanceM(around, b));
    },
  };
}
