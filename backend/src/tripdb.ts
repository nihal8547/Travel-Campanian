import { sql, type Row } from './db.ts';
import type { ScheduledStop } from './planner/types.ts';

export const rowToStop = (r: Row): ScheduledStop => ({
  seq: r.seq, name: r.name, lat: r.lat, lng: r.lng, googlePlaceId: r.google_place_id ?? undefined, eventId: r.event_id ?? undefined, indoor: r.indoor,
  visitMin: Math.round((new Date(r.planned_end).getTime() - new Date(r.planned_start).getTime()) / 60000),
  fixedStart: r.event_id ? r.planned_start : undefined,
  plannedStart: r.planned_start, plannedEnd: r.planned_end, leaveBy: r.leave_by ?? undefined, travelMinFromPrev: r.travel_min_from_prev ?? 0,
  estCostQarPp: r.est_cost_qar_pp ?? undefined, status: r.status, arrivedAt: r.arrived_at ?? undefined, coveredAt: r.covered_at ?? undefined, checks: (r.checks as ScheduledStop['checks']) ?? [],
});

export const stopToRow = (planId: string, s: ScheduledStop) => ({
  plan_id: planId, seq: s.seq, google_place_id: s.googlePlaceId ?? null, event_id: s.eventId ?? null, name: s.name, lat: s.lat, lng: s.lng, indoor: !!s.indoor,
  planned_start: s.plannedStart, planned_end: s.plannedEnd, leave_by: s.leaveBy ?? null, travel_min_from_prev: s.travelMinFromPrev ?? null, est_cost_qar_pp: s.estCostQarPp ?? null,
  status: s.status ?? 'pending', arrived_at: s.arrivedAt ?? null, covered_at: s.coveredAt ?? null, checks: sql.json((s.checks ?? []) as never),
});

export async function loadStops(planId: string): Promise<ScheduledStop[]> {
  const rows = await sql`select * from plan_stops where plan_id = ${planId} order by seq`;
  return rows.map(rowToStop);
}

/** Replace a plan's stops in one transaction */
export async function saveStops(planId: string, stops: ScheduledStop[]) {
  await sql.begin(async (tx) => {
    await tx`delete from plan_stops where plan_id = ${planId}`;
    if (stops.length) await tx`insert into plan_stops ${tx(stops.map((s, i) => stopToRow(planId, { ...s, seq: i })))}`;
  });
}
