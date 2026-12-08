// Free live weather from MET Norway (api.met.no). No key; commercial use allowed with credit
// ("Weather data from MET Norway", CC BY 4.0). Terms ask for an identifying User-Agent and caching.
import type { HourWeather } from './google.ts';
import type { LatLng } from '../planner/types.ts';

const UA = () => process.env.METNO_USER_AGENT || `Wayla/1.3 ${process.env.PUBLIC_URL || 'https://github.com/nihal8547/Travel-Campanian'}`;
const cache = new Map<string, { at: number; hours: HourWeather[] }>();

/** Heat index (feels-like) from temperature °C and humidity %, NOAA Rothfusz formula above 27 °C. */
export function feelsLike(tC: number, rh: number | undefined): number {
  if (rh === undefined || tC < 27) return tC;
  const T = tC * 9 / 5 + 32;
  const hi = -42.379 + 2.04901523 * T + 10.14333127 * rh - 0.22475541 * T * rh - 0.00683783 * T * T - 0.05481717 * rh * rh
    + 0.00122874 * T * T * rh + 0.00085282 * T * rh * rh - 0.00000199 * T * T * rh * rh;
  return Math.round(((hi - 32) * 5 / 9) * 10) / 10;
}

const CONDITION: Record<string, string> = {
  clearsky: 'Clear', fair: 'Mostly clear', partlycloudy: 'Partly cloudy', cloudy: 'Cloudy', fog: 'Fog', rain: 'Rain', lightrain: 'Light rain',
  heavyrain: 'Heavy rain', rainshowers: 'Showers', lightrainshowers: 'Light showers', heavyrainshowers: 'Heavy showers', rainandthunder: 'Thunderstorm',
  sleet: 'Sleet', snow: 'Snow',
};
const condition = (code?: string) => (code ? CONDITION[code.replace(/_(day|night|polartwilight)$/, '')] ?? code.replace(/_.*/, '') : undefined);

export async function metnoHourly(at: LatLng, hours = 48): Promise<HourWeather[]> {
  const key = `${at.lat.toFixed(2)},${at.lng.toFixed(2)}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < 20 * 60_000) return hit.hours.slice(0, hours);
  const base = (process.env.METNO_BASE_URL || 'https://api.met.no/weatherapi').replace(/\/$/, '');
  const res = await fetch(`${base}/locationforecast/2.0/complete?lat=${at.lat.toFixed(4)}&lon=${at.lng.toFixed(4)}`, { headers: { 'User-Agent': UA(), Accept: 'application/json' } });
  if (!res.ok) throw new Error(`metno ${res.status}`);
  const j = (await res.json()) as { properties?: { timeseries?: { time: string; data: { instant: { details: { air_temperature: number; relative_humidity?: number; wind_speed?: number } }; next_1_hours?: { summary?: { symbol_code?: string }; details?: { probability_of_precipitation?: number } }; next_6_hours?: { summary?: { symbol_code?: string }; details?: { probability_of_precipitation?: number } } } }[] } };
  const out = (j.properties?.timeseries ?? []).slice(0, 96).map((t) => {
    const d = t.data.instant.details;
    const next = t.data.next_1_hours ?? t.data.next_6_hours;
    return {
      time: t.time, tempC: d.air_temperature, feelsLikeC: feelsLike(d.air_temperature, d.relative_humidity),
      windKph: d.wind_speed !== undefined ? Math.round(d.wind_speed * 3.6) : undefined,
      rainProb: next?.details?.probability_of_precipitation, condition: condition(next?.summary?.symbol_code), source: 'MET Norway',
    } as HourWeather;
  });
  cache.set(key, { at: Date.now(), hours: out });
  return out.slice(0, hours);
}
