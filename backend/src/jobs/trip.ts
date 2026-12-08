// Every 2 min: backup for when the phone is asleep. Pushes when the user misses a leave time or overstays;
// the app then shows Wayla's re-plan options. No location is collected here.
import { sql } from '../db.ts';
import { detectSignal } from '../planner/trip.ts';
import { dohaClock } from '../planner/time.ts';
import { pushUser } from '../providers/push.ts';
import { loadStops } from '../tripdb.ts';

export async function tripWatchdog() {
  const trips = await sql`select id, user_id, plan_id, last_lat, last_lng, last_prompt_at from trips where ended_at is null limit 500`;
  let sent = 0;
  const now = new Date().toISOString();
  for (const t of trips) {
    if (t.last_prompt_at && Date.now() - new Date(t.last_prompt_at).getTime() < 10 * 60000) continue;
    const stops = await loadStops(t.plan_id);
    if (!stops.length) continue;
    // no recent position: assume "not at any stop" so only time-based signals fire
    const pos = t.last_lat != null ? { lat: t.last_lat, lng: t.last_lng } : { lat: stops[0].lat, lng: stops[0].lng + 1 };
    const sig = detectSignal(stops, pos, now);
    if (sig.type !== 'overstay' && sig.type !== 'missed_leave') continue;
    const s = stops.find((x) => x.seq === sig.seq)!;
    const next = stops.find((x) => x.status === 'pending' && x.seq > s.seq);
    const msg = sig.type === 'missed_leave'
      ? { title: `Time to head to ${s.name}`, body: `It was planned for ${dohaClock(s.plannedStart)}. Tap to leave now, skip it, or let Wayla re-plan.` }
      : { title: `Still enjoying ${s.name}? 😊`, body: next ? `Tap to stay longer or move on to ${next.name}. Wayla will adjust the rest.` : 'Tap if you want Wayla to adjust your plan.' };
    if (await pushUser(t.user_id, 'trip_leave', { ...msg, data: { url: '/trip', signal: sig.type } }, t.id)) sent++;
    await sql`update trips set last_prompt_at = ${now}, last_prompt_kind = ${sig.type} where id = ${t.id}`;
  }
  return { checked: trips.length, sent };
}
