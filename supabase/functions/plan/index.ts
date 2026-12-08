// POST { action: 'approve' | 'reverify' | 'cancel', planId }
// A plan becomes final only when the user approves it. Approval re-verifies if the last check is older than 30 min.
import { admin, HttpError, json, readJson, requireUser, serve } from '../_shared/http.ts';
import { verifyPlan } from '../_shared/planner/verify.ts';
import { liveFacts } from '../_shared/providers/facts.ts';
import type { PlanDraft, VerificationReport } from '../_shared/planner/types.ts';

serve(async (req) => {
  const user = await requireUser(req);
  const { action, planId } = await readJson<{ action: string; planId: string }>(req);
  const db = admin();
  const { data: plan } = await db.from('plans').select('*, plan_stops(*)').eq('id', planId).eq('user_id', user.id).single();
  if (!plan) throw new HttpError(404, 'plan_not_found');

  if (action === 'cancel') {
    await db.from('plans').update({ status: 'cancelled' }).eq('id', planId);
    return json({ ok: true });
  }
  if (action !== 'approve' && action !== 'reverify') throw new HttpError(400, 'bad_action');

  const last = (plan.verification as VerificationReport).checkedAt;
  let report = plan.verification as VerificationReport;
  if (action === 'reverify' || !last || Date.now() - new Date(last).getTime() > 30 * 60000) {
    const stops = (plan.plan_stops as Record<string, unknown>[]).sort((a, b) => (a.seq as number) - (b.seq as number));
    const draft: PlanDraft = {
      title: plan.title, date: plan.plan_date, startAt: new Date(Math.max(Date.now(), new Date(stops[0].planned_start as string).getTime() - ((stops[0].travel_min_from_prev as number) ?? 0) * 60000)).toISOString(),
      origin: { lat: stops[0].lat as number, lng: stops[0].lng as number }, partySize: plan.party_size, budgetQarPp: plan.budget_qar_pp ?? undefined, transport: plan.transport,
      stops: stops.map((s) => ({ name: s.name as string, lat: s.lat as number, lng: s.lng as number, googlePlaceId: (s.google_place_id as string) ?? undefined, eventId: (s.event_id as string) ?? undefined, indoor: s.indoor as boolean,
        visitMin: Math.round((new Date(s.planned_end as string).getTime() - new Date(s.planned_start as string).getTime()) / 60000), estCostQarPp: (s.est_cost_qar_pp as number) ?? undefined })),
    };
    report = await verifyPlan(draft, liveFacts());
    await db.from('plan_stops').delete().eq('plan_id', planId);
    await db.from('plan_stops').insert(report.stops.map((s) => ({ plan_id: planId, seq: s.seq, google_place_id: s.googlePlaceId, event_id: s.eventId, name: s.name, lat: s.lat, lng: s.lng, indoor: !!s.indoor,
      planned_start: s.plannedStart, planned_end: s.plannedEnd, leave_by: s.leaveBy, travel_min_from_prev: s.travelMinFromPrev, est_cost_qar_pp: s.estCostQarPp, checks: s.checks })));
  }
  const approve = action === 'approve' && report.ok;
  await db.from('plans').update({ verification: report, verify_rounds: report.rounds, status: approve ? 'approved' : report.ok ? 'verified' : 'needs_review', approved_at: approve ? new Date().toISOString() : null }).eq('id', planId);
  return json({ ok: report.ok, approved: approve, report });
});
