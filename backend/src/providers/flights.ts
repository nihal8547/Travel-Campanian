// Google has no public flight-price API (QPX Express closed in 2018), and scraping Google Flights breaks its terms.
// We use the free Travelpayouts affiliate program (Aviasales Data API). Prices are CACHED fares, not live:
// always show "seen X hours ago, may change" and send the user to the partner site to book.
import { env, optEnv } from '../env.ts';

export interface Fare {
  airline: string;
  flightNumber?: string;
  departAt: string;
  returnAt?: string;
  priceQar: number;
  transfers: number;
  durationMin?: number;
  originAirport: string;
  destinationAirport: string;
  bookingUrl: string;
  foundAt?: string;
}

const AIRPORTS: Record<string, string> = {
  kochi: 'COK', cochin: 'COK', ernakulam: 'COK', kozhikode: 'CCJ', calicut: 'CCJ', kannur: 'CNN', trivandrum: 'TRV', thiruvananthapuram: 'TRV',
  mumbai: 'BOM', delhi: 'DEL', bengaluru: 'BLR', bangalore: 'BLR', chennai: 'MAA', hyderabad: 'HYD', mangalore: 'IXE', kolkata: 'CCU', goa: 'GOI',
  karachi: 'KHI', lahore: 'LHE', islamabad: 'ISB', dhaka: 'DAC', kathmandu: 'KTM', colombo: 'CMB', manila: 'MNL', cairo: 'CAI', amman: 'AMM', beirut: 'BEY',
  dubai: 'DXB', riyadh: 'RUH', jeddah: 'JED', muscat: 'MCT', london: 'LHR', istanbul: 'IST', nairobi: 'NBO', doha: 'DOH',
};

export function toIata(cityOrCode: string): string | null {
  const s = cityOrCode.trim().toLowerCase();
  if (/^[a-z]{3}$/.test(s)) return s.toUpperCase();
  return AIRPORTS[s] ?? null;
}

export async function cheapestFares(p: { origin: string; destination: string; month: string; oneWay?: boolean; direct?: boolean; limit?: number }): Promise<Fare[]> {
  const qs = new URLSearchParams({
    origin: p.origin, destination: p.destination, departure_at: p.month, currency: 'qar', sorting: 'price',
    one_way: String(p.oneWay ?? true), direct: String(p.direct ?? false), limit: String(p.limit ?? 10), page: '1',
    token: env('TRAVELPAYOUTS_TOKEN'),
  });
  const res = await fetch(`https://api.travelpayouts.com/aviasales/v3/prices_for_dates?${qs}`, { headers: { 'Accept-Encoding': 'gzip' } });
  if (!res.ok) throw new Error(`travelpayouts ${res.status}`);
  const r = await res.json() as { success: boolean; data: { airline: string; flight_number?: string; departure_at: string; return_at?: string; price: number; transfers: number; duration_to?: number; origin_airport: string; destination_airport: string; link: string }[] };
  const marker = optEnv('TRAVELPAYOUTS_MARKER');
  return (r.data ?? []).map((d) => ({
    airline: d.airline,
    flightNumber: d.flight_number,
    departAt: d.departure_at,
    returnAt: d.return_at,
    priceQar: Math.round(d.price),
    transfers: d.transfers,
    durationMin: d.duration_to,
    originAirport: d.origin_airport,
    destinationAirport: d.destination_airport,
    bookingUrl: `https://www.aviasales.com${d.link}${marker ? `&marker=${marker}` : ''}`,
  }));
}
