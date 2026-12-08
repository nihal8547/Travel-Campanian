// Cron every 2 min: backup for when the phone is asleep. Sends a push when the user misses a leave time
// or overstays; the app then shows Wayla's re-plan options. No location is collected here.
import { admin, json, requireCron, serve } from '../_shared/http.ts';
import { detectSignal } from '../_shared/planner/trip.ts';
import { dohaClock } from '../_shared/planner/time.ts';
import { pushUser } from '../_shared/providers/push.ts';
import { loadStops } from '../_shared/tripdb.ts';

serve(async (req) => {
  requireCron(req);
  const db = admin();
  const { data: trips } = await db.from('trips').select('id,user_id,plan_id,last_lat,last_lng,last_ping_at,last_prompt_at,last_prompt_kind').is('ended_at', null).limit(500);
  let sent = 0;
  const now = new Date().toISOString();
  for (const t of trips ?? []) {
    if (t.last_prompt_at && Date.now() - new Date(t.last_prompt_at).getTime() < 10 * 60000) continue;
    const stops = await loadStops(db, t.plan_id);
    const pos = t.last_lat != null ? { lat: t.last_lat, lng: t.last_lng } : { lat: stops[0]?.lat ?? 0, lng: (stops[0]?.lng ?? 0) + 1 };
    const sig = detectSignal(stops, pos, now);
    if (sig.type !== 'overstay' && sig.type !== 'missed_leave') continue;
    const s = stops.find((x) => x.seq === sig.seq)!;
    const next = stops.find((x) => x.status === 'pending' && x.seq > s.seq);
    const msg = sig.type === 'missed_leave'
      ? { title: `Time to head to ${s.name}`, body: `It was planned for ${dohaClock(s.plannedStart)}. Tap to leave now, skip it, or let Wayla re-plan.` }
      : { title: `Still enjoying ${s.name}? 😊`, body: next ? `Tap to stay longer or move on to ${next.name}. Wayla will adjust the rest.` : 'Tap if you want Wayla to adjust your plan.' };
    if (await pushUser(t.user_id, 'trip_leave', { ...msg, data: { url: '/trip', signal: sig.type } }, t.id)) sent++;
    await db.from('trips').update({ last_prompt_at: now, last_prompt_kind: sig.type }).eq('id', t.id);
  }
  return json({ checked: trips?.length ?? 0, sent });
});
