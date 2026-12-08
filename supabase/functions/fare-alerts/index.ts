// Cron daily 08:00 Doha. Checks active fare alerts and pushes when a fare is under the user's price.
import { admin, cached, json, requireCron, serve } from '../_shared/http.ts';
import { cheapestFares } from '../_shared/providers/flights.ts';
import { pushUser } from '../_shared/providers/push.ts';

serve(async (req) => {
  requireCron(req);
  const db = admin();
  const thisMonth = new Date().toISOString().slice(0, 7);
  const { data: alerts } = await db.from('fare_alerts').select('*').eq('active', true).limit(2000);
  let notified = 0;
  for (const a of alerts ?? []) {
    if (a.depart_month < thisMonth) { await db.from('fare_alerts').update({ active: false }).eq('id', a.id); continue; }
    const fares = await cached(`fares:${a.origin}:${a.destination}:${a.depart_month}:false`, 6 * 3600, () => cheapestFares({ origin: a.origin, destination: a.destination, month: a.depart_month, limit: 30 })).catch(() => []);
    const best = fares[0];
    await db.from('fare_alerts').update({ last_checked_at: new Date().toISOString(), last_price_qar: best?.priceQar ?? null }).eq('id', a.id);
    if (!best || best.priceQar > a.max_price_qar) continue;
    if (a.last_notified_at && Date.now() - new Date(a.last_notified_at).getTime() < 3 * 864e5 && a.last_price_qar !== null && best.priceQar >= a.last_price_qar) continue;
    const { data: p } = await db.from('profiles').select('fare_alerts_push').eq('id', a.user_id).single();
    if (!p?.fare_alerts_push) continue;
    const ok = await pushUser(a.user_id, 'fare_alert', { title: `✈️ ${a.origin} → ${a.destination} from QAR ${best.priceQar}`, body: `Under your QAR ${a.max_price_qar} alert. Prices change fast, tap to check.`, data: { url: `/flights?to=${a.destination}&month=${a.depart_month}` } }, a.id);
    if (ok) { notified++; await db.from('fare_alerts').update({ last_notified_at: new Date().toISOString() }).eq('id', a.id); }
  }
  return json({ checked: alerts?.length ?? 0, notified });
});
