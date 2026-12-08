import type { FactsProvider, LatLng, PlanDraft, ReplanOption, ScheduledStop, StopInput } from './types.ts';
import { buildTimeline } from './schedule.ts';
import { addMin, diffMin, dohaClock } from './time.ts';
import { RULES } from './verify.ts';

export interface ReplanCtx {
  transport: PlanDraft['transport'];
  partySize: number;
  /** Latest time the day may run to (ISO) */
  dayEnd: string;
}

const toInput = (s: ScheduledStop): StopInput => ({
  name: s.name, lat: s.lat, lng: s.lng, placeId: s.placeId, eventId: s.eventId, googlePlaceId: s.googlePlaceId,
  category: s.category, indoor: s.indoor, shaded: s.shaded, visitMin: s.visitMin, fixedStart: s.fixedStart, estCostQarPp: s.estCostQarPp,
});

/** Re-time the remaining stops from `departAt`, dropping any that no longer fit. */
async function retime(done: ScheduledStop[], remaining: StopInput[], from: LatLng, departAt: string, ctx: ReplanCtx, facts: FactsProvider) {
  const dropped: string[] = [];
  let rest = [...remaining];
  for (let guard = 0; guard < 6; guard++) {
    const draft: PlanDraft = { title: '', date: '', startAt: departAt, origin: from, partySize: ctx.partySize, transport: ctx.transport, stops: rest };
    const { stops } = await buildTimeline(draft, facts, 0, [], departAt);
    let bad = -1;
    for (let i = 0; i < stops.length; i++) {
      const s = stops[i];
      const missedEvent = s.fixedStart && diffMin(s.plannedStart, s.fixedStart) > RULES.eventLateToleranceMin;
      const tooLate = new Date(s.plannedEnd) > new Date(ctx.dayEnd);
      const closed = !missedEvent && !tooLate && (await facts.stopFacts(s, s.plannedStart, s.plannedEnd)).openForWindow === false;
      if (missedEvent || tooLate || closed) { bad = i; break; }
    }
    if (bad < 0) {
      const offset = done.length;
      if (done.length) done[done.length - 1] = { ...done[done.length - 1], leaveBy: departAt };
      return { stops: [...done, ...stops.map((s, i) => ({ ...s, seq: offset + i }))], dropped };
    }
    // drop the latest flexible stop that does not fit (events are dropped only if missed)
    dropped.push(rest[bad].name);
    rest = rest.filter((_, i) => i !== bad);
  }
  return { stops: done, dropped: [...dropped, ...rest.map((r) => r.name)] };
}

/**
 * Options offered when the user overstays or misses a leave time. The user always picks;
 * nothing is applied silently. 2-3 options, best first.
 */
export async function replanOptions(stops: ScheduledStop[], pos: LatLng, now: string, ctx: ReplanCtx, facts: FactsProvider, extraStayMin = 30): Promise<ReplanOption[]> {
  const done = stops.filter((s) => s.status !== 'pending');
  const pending = stops.filter((s) => s.status === 'pending').map(toInput);
  const opts: ReplanOption[] = [];
  if (!pending.length) return opts;

  const here = stops.find((s) => s.status === 'arrived');
  if (here) {
    const stayUntil = addMin(now, extraStayMin);
    const ext = await retime(done.map((s) => ({ ...s })), pending, pos, stayUntil, ctx, facts);
    opts.push({ id: 'extend', title: `Stay ${extraStayMin} min more`, summary: ext.dropped.length ? `Leave at ${dohaClock(stayUntil)}, skips ${ext.dropped.join(', ')}` : `Leave at ${dohaClock(stayUntil)}, everything still fits`, stops: ext.stops, dropped: ext.dropped });
  }

  const leave = await retime(done.map((s) => ({ ...s })), pending, pos, now, ctx, facts);
  opts.push({ id: 'leave_now', title: 'Leave now', summary: leave.dropped.length ? `Keeps most of the plan, skips ${leave.dropped.join(', ')}` : 'Keeps the whole plan on time', stops: leave.stops, dropped: leave.dropped });

  if (pending.length > 1) {
    const skip = await retime(done.map((s) => ({ ...s })), pending.slice(1), pos, now, ctx, facts);
    opts.push({ id: 'skip_next', title: `Skip ${pending[0].name}`, summary: 'Go straight to the next stop', stops: skip.stops, dropped: [pending[0].name, ...skip.dropped] });
  }

  const alts = await facts.alternatives(pending[0], 'closed', pos);
  const near = alts.find((a) => !stops.some((s) => (s.googlePlaceId ?? s.name) === (a.googlePlaceId ?? a.name)));
  if (near && !pending[0].fixedStart) {
    const swap = await retime(done.map((s) => ({ ...s })), [near, ...pending.slice(1)], pos, now, ctx, facts);
    opts.push({ id: 'swap_nearby', title: `Swap for ${near.name}`, summary: 'Closer to you, saves time', stops: swap.stops, dropped: [pending[0].name, ...swap.dropped] });
  }

  // Best first: fewest dropped stops; then keep the user's original order of preference
  const order = { extend: 0, leave_now: 1, swap_nearby: 2, skip_next: 3 } as const;
  return opts.sort((a, b) => a.dropped.length - b.dropped.length || order[a.id] - order[b.id]).slice(0, 3);
}
