// Trip mode. POST { action, ... }
//  start {planId} | ping {lat,lng,accuracyM} | decide {optionId} | undo {changeId} | end
// The phone sends pings every 1-2 min from a user-started foreground service. Nothing changes without the user's choice.
import { admin, HttpError, json, rateLimit, readJson, requireUser, serve } from '../_shared/http.ts';
import { applySignal, detectSignal, progress } from '../_shared/planner/trip.ts';
import { replanOptions } from '../_shared/planner/replan.ts';
import { dohaClock, dohaToIso } from '../_shared/planner/time.ts';
import { liveFacts } from '../_shared/providers/facts.ts';
import { loadStops, saveStops } from '../_shared/tripdb.ts';

const PROMPT_EVERY_MIN = 10;

serve(async (req) => {
  const user = await requireUser(req);
  const body = await readJson<{ action: string; planId?: string; lat?: number; lng?: number; accuracyM?: number; optionId?: string; changeId?: number; extraMin?: number }>(req);
  const db = admin();
  const now = new Date().toISOString();

  if (body.action === 'start') {
    const { data: plan } = await db.from('plans').select('id,status').eq('id', body.planId!).eq('user_id', user.id).single();
    if (!plan) throw new HttpError(404, 'plan_not_found');
    if (!['approved', 'active'].includes(plan.status)) throw new HttpError(409, 'plan_not_approved');
    await db.from('trips').update({ ended_at: now }).eq('user_id', user.id).is('ended_at', null);
    const { data: trip } = await db.from('trips').insert({ plan_id: plan.id, user_id: user.id }).select('id').single();
    await db.from('plans').update({ status: 'active' }).eq('id', plan.id);
    return json({ tripId: trip!.id, stops: await loadStops(db, plan.id) });
  }

  const { data: trip } = await db.from('trips').select('*, plans(id, transport, party_size, plan_date)').eq('user_id', user.id).is('ended_at', null).maybeSingle();
  if (!trip) throw new HttpError(404, 'no_active_trip');
  const plan = trip.plans as { id: string; transport: 'car'; party_size: number; plan_date: string };
  const ctx = { transport: plan.transport, partySize: plan.party_size, dayEnd: new Date(new Date(dohaToIso(plan.plan_date, '23:59')).getTime() + 3 * 3600e3).toISOString() };

  if (body.action === 'end') {
    await db.from('trips').update({ ended_at: now }).eq('id', trip.id);
    await db.from('plans').update({ status: 'completed' }).eq('id', plan.id);
    return json({ ok: true });
  }

  if (body.action === 'ping') {
    await rateLimit(user.id, 'ping', 600, 40);
    if (typeof body.lat !== 'number' || typeof body.lng !== 'number') throw new HttpError(400, 'bad_location');
    const pos = { lat: body.lat, lng: body.lng, accuracyM: body.accuracyM };
    await db.from('trips').update({ last_lat: pos.lat, last_lng: pos.lng, last_ping_at: now }).eq('id', trip.id);
    let stops = await loadStops(db, plan.id);
    const sig = detectSignal(stops, pos, now);
    if (sig.type === 'arrived' || sig.type === 'covered') {
      stops = applySignal(stops, sig, now);
      const s = stops.find((x) => x.seq === sig.seq)!;
      await db.from('plan_stops').update({ status: s.status, arrived_at: s.arrivedAt ?? null, covered_at: s.coveredAt ?? null }).eq('plan_id', plan.id).eq('seq', sig.seq);
      // a covered stop can immediately be followed by arriving at the next one on the next ping
      const allDone = stops.every((x) => x.status === 'covered' || x.status === 'skipped');
      if (allDone) { await db.from('trips').update({ ended_at: now }).eq('id', trip.id); await db.from('plans').update({ status: 'completed' }).eq('id', plan.id); }
      return json({ signal: sig, stops, progress: progress(stops), done: allDone });
    }
    if (sig.type === 'overstay' || sig.type === 'missed_leave') {
      const recent = trip.last_prompt_at && Date.now() - new Date(trip.last_prompt_at).getTime() < PROMPT_EVERY_MIN * 60000 && trip.last_prompt_kind === sig.type;
      if (recent) return json({ signal: { type: 'none' }, stops, progress: progress(stops) });
      const options = await replanOptions(stops, pos, now, ctx, liveFacts(), sig.type === 'overstay' ? 30 : 0);
      await db.from('trips').update({ last_prompt_at: now, last_prompt_kind: sig.type }).eq('id', trip.id);
      const stop = stops.find((x) => x.seq === sig.seq)!;
      const prompt = sig.type === 'overstay'
        ? `Having a great time at ${stop.name}? 😊 No rush. Here's how we can adjust the rest of your day:`
        : `Looks like you haven't left for ${stop.name} yet (planned ${dohaClock(stop.plannedStart)}). No worries! Pick what suits you:`;
      return json({ signal: sig, prompt, options: options.map((o) => ({ id: o.id, title: o.title, summary: o.summary, dropped: o.dropped })), stops, progress: progress(stops) });
    }
    return json({ signal: sig, stops, progress: progress(stops) });
  }

  if (body.action === 'decide') {
    const before = await loadStops(db, plan.id);
    const pos = { lat: trip.last_lat ?? before[0].lat, lng: trip.last_lng ?? before[0].lng };
    // recompute server-side; never trust a client-sent plan
    const options = await replanOptions(before, pos, now, ctx, liveFacts(), body.extraMin ?? 30);
    const chosen = options.find((o) => o.id === body.optionId);
    if (!chosen) throw new HttpError(409, 'option_expired', 'Plan changed, please refresh');
    await saveStops(db, plan.id, chosen.stops);
    const { data: change } = await db.from('plan_changes').insert({ plan_id: plan.id, kind: chosen.id === 'skip_next' ? 'skip' : chosen.id === 'swap_nearby' ? 'swap' : chosen.id === 'extend' ? 'extend' : 'leave_now', before, after: chosen.stops, reason: chosen.summary, accepted_at: now }).select('id').single();
    await db.from('trips').update({ last_prompt_at: null, last_prompt_kind: null }).eq('id', trip.id);
    return json({ changeId: change!.id, stops: chosen.stops, dropped: chosen.dropped, progress: progress(chosen.stops) });
  }

  if (body.action === 'undo') {
    const { data: ch } = await db.from('plan_changes').select('*').eq('id', body.changeId!).eq('plan_id', plan.id).is('undone_at', null).single();
    if (!ch) throw new HttpError(404, 'change_not_found');
    const current = await loadStops(db, plan.id);
    // keep progress made since the change
    const restored = (ch.before as typeof current).map((s) => current.find((c) => c.name === s.name && c.status !== 'pending') ?? s);
    await saveStops(db, plan.id, restored);
    await db.from('plan_changes').update({ undone_at: now }).eq('id', ch.id);
    return json({ stops: restored, progress: progress(restored) });
  }

  throw new HttpError(400, 'bad_action');
});
