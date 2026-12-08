// GET ?to=Kochi&month=2027-01[&from=DOH&direct=1]  -> recent cheapest fares (cached 6 h)
import { cached, HttpError, json, rateLimit, requireUser, serve } from '../_shared/http.ts';
import { cheapestFares, toIata } from '../_shared/providers/flights.ts';

serve(async (req) => {
  const user = await requireUser(req);
  await rateLimit(user.id, 'flights', 3600, 30);
  const u = new URL(req.url);
  const origin = toIata(u.searchParams.get('from') ?? 'DOH');
  const dest = toIata(u.searchParams.get('to') ?? '');
  const month = u.searchParams.get('month') ?? '';
  if (!origin || !dest || !/^\d{4}-\d{2}$/.test(month)) throw new HttpError(400, 'bad_query');
  const direct = u.searchParams.get('direct') === '1';
  const key = `fares:${origin}:${dest}:${month}:${direct}`;
  const fares = await cached(key, 6 * 3600, () => cheapestFares({ origin, destination: dest, month, direct, limit: 30 }));
  // price-by-day strip for the month
  const byDay: Record<string, number> = {};
  for (const f of fares) { const d = f.departAt.slice(0, 10); byDay[d] = Math.min(byDay[d] ?? Infinity, f.priceQar); }
  return json({ origin, destination: dest, month, fares, byDay, disclaimer: 'Recent fares from our partner. Prices can change; the final price is on the partner site.' });
});
