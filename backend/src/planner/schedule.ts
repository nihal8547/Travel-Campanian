import type { FactsProvider, PlanDraft, ScheduledStop, StopInput } from './types.ts';
import { addMin, maxIso, roundUp5 } from './time.ts';

/** Buffer added to each leg for parking / walking in */
export const LEG_BUFFER_MIN = 10;

/**
 * Turn an ordered list of stops into a timed timeline with leave-by times.
 * Fixed-start stops (events) wait for their start time.
 */
export async function buildTimeline(draft: PlanDraft, facts: FactsProvider, fromIndex = 0, prefix: ScheduledStop[] = [], startAt?: string): Promise<{ stops: ScheduledStop[]; travelMin: number }> {
  const stops: ScheduledStop[] = [...prefix];
  let cursor = startAt ?? draft.startAt;
  let pos = prefix.length ? { lat: prefix[prefix.length - 1].lat, lng: prefix[prefix.length - 1].lng } : draft.origin;
  let travelTotal = 0;
  const list: StopInput[] = draft.stops.slice(fromIndex);
  for (const s of list) {
    const leg = await facts.travelMinutes(pos, s, cursor, draft.transport);
    const travel = leg.minutes + LEG_BUFFER_MIN;
    travelTotal += travel;
    let start = roundUp5(addMin(cursor, travel));
    if (s.fixedStart) start = maxIso(start, s.fixedStart);
    const end = addMin(start, s.visitMin);
    const prev = stops[stops.length - 1];
    if (prev) prev.leaveBy = addMin(start, -travel) < prev.plannedEnd ? prev.plannedEnd : addMin(start, -travel);
    stops.push({ ...s, seq: stops.length, plannedStart: start, plannedEnd: end, travelMinFromPrev: travel, status: 'pending', checks: [] });
    cursor = end;
    pos = s;
  }
  const last = stops[stops.length - 1];
  if (last && !last.leaveBy) last.leaveBy = last.plannedEnd;
  return { stops, travelMin: travelTotal };
}
