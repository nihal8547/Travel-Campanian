import type { LatLng, ScheduledStop, TripSignal } from './types.ts';
import { distanceM } from './geo.ts';
import { diffMin } from './time.ts';

export const TRIP = { arriveRadiusM: 150, leaveRadiusM: 300, graceMin: 5, accuracyMaxM: 100 };

/**
 * Decide what a fresh location ping means. Pure and deterministic so the phone and
 * the server watchdog agree. Bad GPS fixes (accuracy > 100 m) are ignored.
 */
export function detectSignal(stops: ScheduledStop[], pos: LatLng & { accuracyM?: number }, now: string): TripSignal {
  if ((pos.accuracyM ?? 0) > TRIP.accuracyMaxM) return { type: 'none' };
  const here = stops.find((s) => s.status === 'arrived');
  if (here) {
    if (distanceM(pos, here) > TRIP.leaveRadiusM) return { type: 'covered', seq: here.seq };
    const over = diffMin(now, here.leaveBy ?? here.plannedEnd);
    if (over > TRIP.graceMin) return { type: 'overstay', seq: here.seq, overMin: over };
    return { type: 'none' };
  }
  const next = stops.find((s) => s.status === 'pending');
  if (!next) return { type: 'none' };
  if (distanceM(pos, next) <= TRIP.arriveRadiusM) return { type: 'arrived', seq: next.seq };
  // should already be on the way?
  const shouldLeaveAt = new Date(new Date(next.plannedStart).getTime() - next.travelMinFromPrev * 60000).toISOString();
  const late = diffMin(now, shouldLeaveAt);
  if (late > TRIP.graceMin) return { type: 'missed_leave', seq: next.seq, lateMin: late };
  return { type: 'none' };
}

/** Apply arrived/covered to the stops list (returns a new array) */
export function applySignal(stops: ScheduledStop[], sig: TripSignal, now: string): ScheduledStop[] {
  if (sig.type !== 'arrived' && sig.type !== 'covered') return stops;
  return stops.map((s) => {
    if (s.seq !== sig.seq) return s;
    return sig.type === 'arrived' ? { ...s, status: 'arrived', arrivedAt: now } : { ...s, status: 'covered', coveredAt: now };
  });
}

export function progress(stops: ScheduledStop[]) {
  const done = stops.filter((s) => s.status === 'covered' || s.status === 'skipped').length;
  return { done, total: stops.length, label: `${done} of ${stops.length} places` };
}
