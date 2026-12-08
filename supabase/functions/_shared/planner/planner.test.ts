import { describe, expect, it } from 'vitest';
import type { FactsProvider, PlanDraft, StopInput, StopFacts } from './index.ts';
import { verifyPlan, detectSignal, applySignal, replanOptions, buildTimeline, distanceM, decodePolyline, dohaClock, dohaToIso } from './index.ts';

const DOHA = { lat: 25.2854, lng: 51.531 };
const MIA: StopInput = { name: 'MIA', lat: 25.2955, lng: 51.5393, category: 'museum', indoor: true, visitMin: 120, estCostQarPp: 0, googlePlaceId: 'mia' };
const CORNICHE: StopInput = { name: 'Corniche', lat: 25.3006, lng: 51.5226, category: 'park', visitMin: 60, estCostQarPp: 0, googlePlaceId: 'corniche' };
const BIRYANI: StopInput = { name: 'Biryani A', lat: 25.27, lng: 51.53, category: 'food', indoor: true, visitMin: 60, estCostQarPp: 35, googlePlaceId: 'bA' };
const BIRYANI_B: StopInput = { name: 'Biryani B', lat: 25.271, lng: 51.531, category: 'food', indoor: true, visitMin: 60, estCostQarPp: 25, googlePlaceId: 'bB' };
const VILLAGIO: StopInput = { name: 'Villaggio', lat: 25.26, lng: 51.44, category: 'mall', indoor: true, visitMin: 90, estCostQarPp: 20, googlePlaceId: 'vil' };

function fakeFacts(over: Record<string, Partial<StopFacts>> = {}, alts: Record<string, StopInput[]> = {}): FactsProvider {
  return {
    async travelMinutes(a, b) { return { minutes: Math.max(5, Math.round(distanceM(a, b) / 500)), trafficLevel: 'clear', distanceKm: distanceM(a, b) / 1000 }; },
    async stopFacts(stop) { return { exists: true, openForWindow: true, rating: 4.5, ratingCount: 900, feelsLikeC: 30, tempC: 28, ...(over[stop.googlePlaceId ?? stop.name] ?? {}) }; },
    async alternatives(stop) { return alts[stop.googlePlaceId ?? stop.name] ?? []; },
  };
}

const base = (stops: StopInput[], extra: Partial<PlanDraft> = {}): PlanDraft => ({
  title: 'Friday', date: '2027-01-15', startAt: dohaToIso('2027-01-15', '14:00'), origin: DOHA, partySize: 4, transport: 'car', stops, ...extra,
});

describe('time + geo', () => {
  it('formats Doha clock (UTC+3)', () => { expect(dohaClock('2027-01-15T13:15:00.000Z')).toBe('4:15 PM'); });
  it('decodes a polyline', () => { expect(decodePolyline('_p~iF~ps|U_ulLnnqC_mqNvxq`@')).toHaveLength(3); });
});

describe('timeline', () => {
  it('schedules stops in order with leave-by times', async () => {
    const { stops } = await buildTimeline(base([MIA, CORNICHE]), fakeFacts());
    expect(stops).toHaveLength(2);
    expect(new Date(stops[1].plannedStart) >= new Date(stops[0].plannedEnd)).toBe(true);
    expect(stops[0].leaveBy).toBeDefined();
  });
  it('waits for a fixed event start', async () => {
    const ev = { ...CORNICHE, name: 'Fireworks', fixedStart: dohaToIso('2027-01-15', '20:30'), googlePlaceId: 'fw' };
    const { stops } = await buildTimeline(base([MIA, ev]), fakeFacts());
    expect(stops[1].plannedStart).toBe(ev.fixedStart);
  });
});

describe('verification', () => {
  it('passes a good plan in one round with live checks', async () => {
    const r = await verifyPlan(base([MIA, BIRYANI]), fakeFacts());
    expect(r.ok).toBe(true);
    expect(r.rounds).toBe(1);
    expect(r.stops[1].checks.some((c) => c.key === 'rating' && c.status === 'good')).toBe(true);
  });
  it('swaps a low-rated restaurant for a better one', async () => {
    const r = await verifyPlan(base([MIA, BIRYANI]), fakeFacts({ bA: { rating: 3.6 } }, { bA: [BIRYANI_B] }));
    expect(r.ok).toBe(true);
    expect(r.stops[1].name).toBe('Biryani B');
    expect(r.fixes[0]).toMatch(/Swapped/);
    expect(r.rounds).toBe(2);
  });
  it('swaps an outdoor stop in extreme heat for an indoor one', async () => {
    const r = await verifyPlan(base([CORNICHE]), fakeFacts({ corniche: { feelsLikeC: 44 } }, { corniche: [VILLAGIO] }));
    expect(r.stops[0].name).toBe('Villaggio');
    expect(r.ok).toBe(true);
  });
  it('stops after 3 rounds and reports issues when nothing can fix it', async () => {
    const r = await verifyPlan(base([MIA, BIRYANI]), fakeFacts({ bA: { rating: 3.0 } }));
    expect(r.ok).toBe(false);
    expect(r.issues[0].code).toBe('low_rating');
    expect(r.rounds).toBeLessThanOrEqual(3);
  });
  it('flags over budget and swaps to a cheaper stop', async () => {
    const r = await verifyPlan(base([BIRYANI], { budgetQarPp: 25 }), fakeFacts({}, { bA: [BIRYANI_B] }));
    expect(r.stops[0].name).toBe('Biryani B');
    expect(r.ok).toBe(true);
  });
  it('removes a closed place when there is no alternative', async () => {
    const r = await verifyPlan(base([MIA, CORNICHE]), fakeFacts({ mia: { openForWindow: false } }));
    expect(r.stops.map((s) => s.name)).toEqual(['Corniche']);
  });
  it('shortens an earlier stop to reach an event on time', async () => {
    const ev = { ...CORNICHE, name: 'Fireworks', googlePlaceId: 'fw', fixedStart: dohaToIso('2027-01-15', '15:30') };
    const r = await verifyPlan(base([{ ...MIA, visitMin: 180 }, ev]), fakeFacts());
    expect(r.ok).toBe(true);
    expect(r.stops[0].visitMin).toBeLessThan(180);
  });
});

describe('trip mode', () => {
  it('marks arrived, then covered after leaving', async () => {
    const { stops } = await buildTimeline(base([MIA, CORNICHE]), fakeFacts());
    const t = stops[0].plannedStart;
    const s1 = detectSignal(stops, { lat: MIA.lat, lng: MIA.lng }, t);
    expect(s1).toEqual({ type: 'arrived', seq: 0 });
    const after = applySignal(stops, s1, t);
    const s2 = detectSignal(after, { lat: 25.31, lng: 51.53 }, t);
    expect(s2).toEqual({ type: 'covered', seq: 0 });
  });
  it('ignores inaccurate GPS fixes', async () => {
    const { stops } = await buildTimeline(base([MIA]), fakeFacts());
    expect(detectSignal(stops, { lat: MIA.lat, lng: MIA.lng, accuracyM: 500 }, stops[0].plannedStart).type).toBe('none');
  });
  it('detects overstay and missed leave time', async () => {
    const { stops } = await buildTimeline(base([MIA, CORNICHE]), fakeFacts());
    const arrived = applySignal(stops, { type: 'arrived', seq: 0 }, stops[0].plannedStart);
    const late = new Date(new Date(arrived[0].leaveBy!).getTime() + 20 * 60000).toISOString();
    const sig = detectSignal(arrived, { lat: MIA.lat, lng: MIA.lng }, late);
    expect(sig.type).toBe('overstay');
    const missed = detectSignal(stops, DOHA, new Date(new Date(stops[0].plannedStart).getTime() + 30 * 60000).toISOString());
    expect(missed.type).toBe('missed_leave');
  });
  it('offers 2-3 re-plans and never loses covered stops', async () => {
    const { stops } = await buildTimeline(base([MIA, BIRYANI, CORNICHE]), fakeFacts());
    const arrived = applySignal(stops, { type: 'arrived', seq: 0 }, stops[0].plannedStart);
    const now = new Date(new Date(arrived[0].plannedEnd).getTime() + 15 * 60000).toISOString();
    const opts = await replanOptions(arrived, MIA, now, { transport: 'car', partySize: 4, dayEnd: dohaToIso('2027-01-15', '23:59') }, fakeFacts({}, { bA: [BIRYANI_B] }));
    expect(opts.length).toBeGreaterThanOrEqual(2);
    expect(opts.length).toBeLessThanOrEqual(3);
    for (const o of opts) expect(o.stops[0].name).toBe('MIA');
  });
  it('drops stops that no longer fit the day', async () => {
    const { stops } = await buildTimeline(base([MIA, BIRYANI, CORNICHE]), fakeFacts());
    const arrived = applySignal(stops, { type: 'arrived', seq: 0 }, stops[0].plannedStart);
    const now = dohaToIso('2027-01-15', '22:30');
    const opts = await replanOptions(arrived, MIA, now, { transport: 'car', partySize: 4, dayEnd: dohaToIso('2027-01-15', '23:59') }, fakeFacts());
    const leave = opts.find((o) => o.id === 'leave_now')!;
    expect(leave.dropped.length).toBeGreaterThan(0);
  });
});

import { openForWindow } from './hours.ts';
describe('opening hours', () => {
  const p = { regularOpeningHours: { periods: [{ open: { day: 5, hour: 13, minute: 30 }, close: { day: 5, hour: 23, minute: 0 } }, { open: { day: 6, hour: 18, minute: 0 }, close: { day: 0, hour: 2, minute: 0 } }] } };
  it('open on Friday afternoon (after prayer)', () => { expect(openForWindow(p, '2027-01-15T11:00:00Z', '2027-01-15T13:00:00Z').open).toBe(true); });
  it('closed on Friday morning', () => { expect(openForWindow(p, '2027-01-15T06:00:00Z', '2027-01-15T08:00:00Z').open).toBe(false); });
  it('handles past-midnight closing', () => { expect(openForWindow(p, '2027-01-16T19:00:00Z', '2027-01-16T22:30:00Z').open).toBe(true); });
  it('unknown hours = null', () => { expect(openForWindow({}, '2027-01-15T11:00:00Z', '2027-01-15T13:00:00Z').open).toBeNull(); });
});
