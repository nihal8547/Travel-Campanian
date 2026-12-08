import { sql } from '../db.ts';
import { cached } from '../http.ts';
import { cheapestFares } from '../providers/flights.ts';
import { pushUser } from '../providers/push.ts';

// Thursday 17:00 Doha. Opt-in only, max 2 offer/event pushes per user per week.
export async function weekendDrop() {
  const weekendEnd = new Date(Date.now() + 3 * 864e5).toISOString();
  const [offers, events] = await Promise.all([
    sql`select id, title, merchant_name, category, discount_text from offers where status = 'published' and ends_at > now() and starts_at < ${weekendEnd} limit 50`,
    sql`select id, title_en, category, starts_at, is_free from events where status = 'published' and starts_at > now() and starts_at < ${weekendEnd} limit 50`,
  ]);
  if (!offers.length && !events.length) return { sent: 0, reason: 'nothing_this_weekend' };
  const users = await sql`select id, interests, has_kids from profiles where weekend_drop limit 10000`;
  let sent = 0;
  for (const u of users) {
    const interests = new Set<string>(u.interests ?? []);
    const likes = (c: string) => interests.has(c) || (u.has_kids && c === 'family');
    const pickOffers = [...offers.filter((o) => likes(o.category)), ...offers].slice(0, 3);
    const pickEvents = [...events.filter((e) => likes(e.category)), ...events].slice(0, 2);
    const names = [...pickEvents.map((e) => e.title_en as string), ...pickOffers.map((o) => o.merchant_name as string)].filter((v, i, a) => a.indexOf(v) === i).slice(0, 3);
    if (!names.length) continue;
    const ok = await pushUser(u.id, 'weekend_drop', { title: '🎉 Your Weekend Drop is here', body: `${names.join(' · ')} and more picks for you this weekend.`, data: { url: '/explore' } }, new Date().toISOString().slice(0, 10), 2);
    if (ok) sent++;
  }
  return { users: users.length, sent };
}

// Daily 08:00 Doha. Pushes when a fare drops under the user's price.
export async function fareAlerts() {
  const thisMonth = new Date().toISOString().slice(0, 7);
  const alerts = await sql`select a.*, p.fare_alerts_push from fare_alerts a join profiles p on p.id = a.user_id where a.active limit 2000`;
  let notified = 0;
  for (const a of alerts) {
    if (a.depart_month < thisMonth) { await sql`update fare_alerts set active = false where id = ${a.id}`; continue; }
    const fares = await cached(`fares:${a.origin}:${a.destination}:${a.depart_month}:false`, 6 * 3600, () => cheapestFares({ origin: a.origin, destination: a.destination, month: a.depart_month, limit: 30 })).catch(() => []);
    const best = fares[0];
    await sql`update fare_alerts set last_checked_at = now(), last_price_qar = ${best?.priceQar ?? null} where id = ${a.id}`;
    if (!best || best.priceQar > a.max_price_qar || !a.fare_alerts_push) continue;
    if (a.last_notified_at && Date.now() - new Date(a.last_notified_at).getTime() < 3 * 864e5 && a.last_price_qar !== null && best.priceQar >= a.last_price_qar) continue;
    const ok = await pushUser(a.user_id, 'fare_alert', { title: `✈️ ${a.origin} → ${a.destination} from QAR ${best.priceQar}`, body: `Under your QAR ${a.max_price_qar} alert. Prices change fast, tap to check.`, data: { url: `/flights?to=${a.destination}&month=${a.depart_month}` } }, a.id);
    if (ok) { notified++; await sql`update fare_alerts set last_notified_at = now() where id = ${a.id}`; }
  }
  return { checked: alerts.length, notified };
}

// Daily: PDPPL data minimisation + housekeeping
export async function retention() {
  await sql`select run_retention()`;
  await sql`select cleanup_sessions()`;
  await sql`delete from notifications_log where sent_at < now() - interval '180 days'`;
  return { ok: true };
}
