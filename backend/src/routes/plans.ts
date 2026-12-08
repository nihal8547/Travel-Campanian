// Plans (approve / re-verify / cancel) and trip mode.
// Trip: the phone sends pings every 1-2 min from a user-started foreground service. Nothing changes without the user's choice.
import type { FastifyInstance } from 'fastify';
import { sql } from '../db.ts';
import { HttpError, isUuid, num, rateLimit, requireUser, str } from '../http.ts';
import { verifyPlan } from '../planner/verify.ts';
import { applySignal, detectSignal, progress } from '../planner/trip.ts';
import { replanOptions } from '../planner/replan.ts';
import { dohaClock, dohaToIso } from '../planner/time.ts';
import type { PlanDraft, ScheduledStop, VerificationReport } from '../planner/types.ts';
import { liveFacts } from '../providers/facts.ts';
import { loadStops, saveStops } from '../tripdb.ts';

const PROMPT_EVERY_MIN = 10;

export async function planRoutes(app: FastifyInstance) {
  // A plan becomes final only when the user approves it. Approval re-verifies if the last check is older than 30 min.
  app.post('/plan', async (req) => {
    const user = await requireUser(req);
    const { action, planId } = (req.body ?? {}) as { action?: string; planId?: string };
    if (!isUuid(planId)) throw new HttpError(404, 'plan_not_found');
    const [plan] = await sql`select * from plans where id = ${planId} and user_id = ${user.id}`;
    if (!plan) throw new HttpError(404, 'plan_not_found');
    if (action === 'cancel') { await sql`update plans set status = 'cancelled' where id = ${planId}`; return { ok: true }; }
    if (action !== 'approve' && action !== 'reverify') throw new HttpError(400, 'bad_action');
    await rateLimit(user.id, 'verify', 3600, 30);

    let report = plan.verification as VerificationReport;
    const last = report?.checkedAt;
    if (action === 'reverify' || !last || Date.now() - new Date(last).getTime() > 30 * 60000) {
      const stops = await loadStops(planId);
      if (!stops.length) throw new HttpError(409, 'plan_empty');
      const draft: PlanDraft = {
        title: plan.title, date: plan.plan_date,
        startAt: new Date(Math.max(Date.now(), new Date(stops[0].plannedStart).getTime() - (stops[0].travelMinFromPrev ?? 0) * 60000)).toISOString(),
        origin: { lat: stops[0].lat, lng: stops[0].lng }, partySize: plan.party_size, budgetQarPp: plan.budget_qar_pp ?? undefined, transport: plan.transport,
        stops: stops.map((s) => ({ name: s.name, lat: s.lat, lng: s.lng, googlePlaceId: s.googlePlaceId, eventId: s.eventId, indoor: s.indoor, visitMin: s.visitMin, estCostQarPp: s.estCostQarPp, fixedStart: s.fixedStart })),
      };
      report = await verifyPlan(draft, liveFacts());
      await saveStops(planId, report.stops);
    }
    const approve = action === 'approve' && report.ok;
    await sql`update plans set verification = ${sql.json(report as never)}, verify_rounds = ${report.rounds},
      status = ${approve ? 'approved' : report.ok ? 'verified' : 'needs_review'}, approved_at = ${approve ? new Date().toISOString() : null} where id = ${planId}`;
    return { ok: report.ok, approved: approve, report };
  });

  // What the Trip screen shows: the active trip, else the latest approved plan
  app.get('/trip/current', async (req) => {
    const user = await requireUser(req);
    const [trip] = await sql`select id, plan_id from trips where user_id = ${user.id} and ended_at is null`;
    const planId = trip?.plan_id ?? (await sql`select id from plans where user_id = ${user.id} and status = 'approved' order by plan_date desc, created_at desc limit 1`)[0]?.id;
    if (!planId) return { active: false, plan: null, stops: [] };
    const [plan] = await sql`select id, title, plan_date, status from plans where id = ${planId}`;
    const stops = await loadStops(planId);
    return { active: !!trip, tripId: trip?.id ?? null, plan, stops, progress: progress(stops) };
  });

  app.post('/trip', async (req) => {
    const user = await requireUser(req);
    const body = (req.body ?? {}) as { action?: string; planId?: string; lat?: number; lng?: number; accuracyM?: number; optionId?: string; changeId?: number; extraMin?: number };
    const now = new Date().toISOString();

    if (body.action === 'start') {
      if (!isUuid(body.planId)) throw new HttpError(404, 'plan_not_found');
      const [plan] = await sql`select id, status from plans where id = ${body.planId} and user_id = ${user.id}`;
      if (!plan) throw new HttpError(404, 'plan_not_found');
      if (!['approved', 'active'].includes(plan.status)) throw new HttpError(409, 'plan_not_approved');
      const [trip] = await sql.begin(async (tx) => {
        await tx`update trips set ended_at = ${now} where user_id = ${user.id} and ended_at is null`;
        await tx`update plans set status = 'active' where id = ${plan.id}`;
        return tx`insert into trips (plan_id, user_id) values (${plan.id}, ${user.id}) returning id`;
      });
      return { tripId: trip.id, stops: await loadStops(plan.id) };
    }

    const [trip] = await sql`select t.*, p.transport, p.party_size, p.plan_date from trips t join plans p on p.id = t.plan_id where t.user_id = ${user.id} and t.ended_at is null`;
    if (!trip) throw new HttpError(404, 'no_active_trip');
    const planId = trip.plan_id as string;
    const ctx = { transport: trip.transport, partySize: trip.party_size, dayEnd: new Date(new Date(dohaToIso(trip.plan_date, '23:59')).getTime() + 3 * 3600e3).toISOString() };

    if (body.action === 'end') {
      await sql`update trips set ended_at = ${now} where id = ${trip.id}`;
      await sql`update plans set status = 'completed' where id = ${planId}`;
      return { ok: true };
    }

    if (body.action === 'ping') {
      await rateLimit(user.id, 'ping', 600, 40);
      const lat = num(body.lat), lng = num(body.lng);
      if (lat === undefined || lng === undefined || Math.abs(lat) > 90 || Math.abs(lng) > 180) throw new HttpError(400, 'bad_location');
      const pos = { lat, lng, accuracyM: num(body.accuracyM) };
      await sql`update trips set last_lat = ${lat}, last_lng = ${lng}, last_ping_at = ${now} where id = ${trip.id}`;
      let stops = await loadStops(planId);
      const sig = detectSignal(stops, pos, now);
      if (sig.type === 'arrived' || sig.type === 'covered') {
        stops = applySignal(stops, sig, now);
        const s = stops.find((x) => x.seq === sig.seq)!;
        await sql`update plan_stops set status = ${s.status}, arrived_at = ${s.arrivedAt ?? null}, covered_at = ${s.coveredAt ?? null} where plan_id = ${planId} and seq = ${sig.seq}`;
        const allDone = stops.every((x) => x.status === 'covered' || x.status === 'skipped');
        if (allDone) { await sql`update trips set ended_at = ${now} where id = ${trip.id}`; await sql`update plans set status = 'completed' where id = ${planId}`; }
        return { signal: sig, stops, progress: progress(stops), done: allDone };
      }
      if (sig.type === 'overstay' || sig.type === 'missed_leave') {
        const recent = trip.last_prompt_at && Date.now() - new Date(trip.last_prompt_at).getTime() < PROMPT_EVERY_MIN * 60000 && trip.last_prompt_kind === sig.type;
        if (recent) return { signal: { type: 'none' }, stops, progress: progress(stops) };
        const options = await replanOptions(stops, pos, now, ctx, liveFacts(), sig.type === 'overstay' ? 30 : 0);
        await sql`update trips set last_prompt_at = ${now}, last_prompt_kind = ${sig.type} where id = ${trip.id}`;
        const stop = stops.find((x) => x.seq === sig.seq)!;
        const prompt = sig.type === 'overstay'
          ? `Having a great time at ${stop.name}? 😊 No rush. Here's how we can adjust the rest of your day:`
          : `Looks like you haven't left for ${stop.name} yet (planned ${dohaClock(stop.plannedStart)}). No worries! Pick what suits you:`;
        return { signal: sig, prompt, options: options.map((o) => ({ id: o.id, title: o.title, summary: o.summary, dropped: o.dropped })), stops, progress: progress(stops) };
      }
      return { signal: sig, stops, progress: progress(stops) };
    }

    if (body.action === 'decide') {
      const before = await loadStops(planId);
      const pos = { lat: trip.last_lat ?? before[0].lat, lng: trip.last_lng ?? before[0].lng };
      // recompute server-side; never trust a client-sent plan
      const options = await replanOptions(before, pos, now, ctx, liveFacts(), num(body.extraMin, 30)!);
      const chosen = options.find((o) => o.id === str(body.optionId));
      if (!chosen) throw new HttpError(409, 'option_expired', 'Plan changed, please refresh');
      await saveStops(planId, chosen.stops);
      const kind = chosen.id === 'skip_next' ? 'skip' : chosen.id === 'swap_nearby' ? 'swap' : chosen.id === 'extend' ? 'extend' : 'leave_now';
      const [change] = await sql`insert into plan_changes (plan_id, kind, before, after, reason, accepted_at)
        values (${planId}, ${kind}, ${sql.json(before as never)}, ${sql.json(chosen.stops as never)}, ${chosen.summary}, ${now}) returning id`;
      await sql`update trips set last_prompt_at = null, last_prompt_kind = null where id = ${trip.id}`;
      return { changeId: Number(change.id), stops: chosen.stops, dropped: chosen.dropped, progress: progress(chosen.stops) };
    }

    if (body.action === 'undo') {
      const changeId = num(body.changeId);
      if (changeId === undefined) throw new HttpError(404, 'change_not_found');
      const [ch] = await sql`select * from plan_changes where id = ${changeId} and plan_id = ${planId} and undone_at is null`;
      if (!ch) throw new HttpError(404, 'change_not_found');
      const current = await loadStops(planId);
      // keep progress made since the change
      const restored = (ch.before as ScheduledStop[]).map((s) => current.find((c) => c.name === s.name && c.status !== 'pending') ?? s);
      await saveStops(planId, restored);
      await sql`update plan_changes set undone_at = ${now} where id = ${ch.id}`;
      return { stops: restored, progress: progress(restored) };
    }

    throw new HttpError(400, 'bad_action');
  });
}
