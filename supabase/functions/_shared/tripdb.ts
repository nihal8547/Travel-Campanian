import type { SupabaseClient } from 'npm:@supabase/supabase-js@2';
import type { ScheduledStop } from './planner/types.ts';

export interface StopRow {
  id: string; plan_id: string; seq: number; google_place_id: string | null; event_id: string | null; name: string; lat: number; lng: number; indoor: boolean;
  planned_start: string; planned_end: string; leave_by: string | null; travel_min_from_prev: number | null; est_cost_qar_pp: number | null;
  status: ScheduledStop['status']; arrived_at: string | null; covered_at: string | null; checks: unknown;
}

export const rowToStop = (r: StopRow): ScheduledStop => ({
  seq: r.seq, name: r.name, lat: r.lat, lng: r.lng, googlePlaceId: r.google_place_id ?? undefined, eventId: r.event_id ?? undefined, indoor: r.indoor,
  visitMin: Math.round((new Date(r.planned_end).getTime() - new Date(r.planned_start).getTime()) / 60000),
  fixedStart: r.event_id ? r.planned_start : undefined,
  plannedStart: r.planned_start, plannedEnd: r.planned_end, leaveBy: r.leave_by ?? undefined, travelMinFromPrev: r.travel_min_from_prev ?? 0,
  estCostQarPp: r.est_cost_qar_pp ?? undefined, status: r.status, arrivedAt: r.arrived_at ?? undefined, coveredAt: r.covered_at ?? undefined, checks: (r.checks as ScheduledStop['checks']) ?? [],
});

export const stopToRow = (planId: string, s: ScheduledStop) => ({
  plan_id: planId, seq: s.seq, google_place_id: s.googlePlaceId ?? null, event_id: s.eventId ?? null, name: s.name, lat: s.lat, lng: s.lng, indoor: !!s.indoor,
  planned_start: s.plannedStart, planned_end: s.plannedEnd, leave_by: s.leaveBy ?? null, travel_min_from_prev: s.travelMinFromPrev, est_cost_qar_pp: s.estCostQarPp ?? null,
  status: s.status, arrived_at: s.arrivedAt ?? null, covered_at: s.coveredAt ?? null, checks: s.checks,
});

export async function loadStops(db: SupabaseClient, planId: string): Promise<ScheduledStop[]> {
  const { data, error } = await db.from('plan_stops').select('*').eq('plan_id', planId).order('seq');
  if (error) throw error;
  return (data as StopRow[]).map(rowToStop);
}

/** Replace a plan's stops atomically enough for one user (delete + insert in seq order) */
export async function saveStops(db: SupabaseClient, planId: string, stops: ScheduledStop[]) {
  const { error: e1 } = await db.from('plan_stops').delete().eq('plan_id', planId);
  if (e1) throw e1;
  const { error: e2 } = await db.from('plan_stops').insert(stops.map((s, i) => stopToRow(planId, { ...s, seq: i })));
  if (e2) throw e2;
}
