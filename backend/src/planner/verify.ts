import type { Check, FactsProvider, PlanDraft, StopInput, VerificationReport } from './types.ts';
import { buildTimeline } from './schedule.ts';
import { addMin, diffMin, dohaClock } from './time.ts';

export const RULES = {
  minRating: 4.0,
  minRatingCount: 100,
  heatFeelsLikeC: 38,
  rainWarnProb: 60,
  budgetTolerance: 1.1,
  eventLateToleranceMin: 15,
  maxRounds: 3,
};

const FOOD = new Set(['food', 'cafe']);

interface Issue { stopSeq: number | null; code: string; message: string; fix?: (d: PlanDraft) => Promise<string | null> }

/**
 * The verification pipeline. Gemini only drafts; this decides.
 * Runs up to RULES.maxRounds: build timeline -> check every stop with live facts -> auto-fix -> repeat.
 * A plan is only ever "verified" (never "final"): the user still approves it.
 */
export async function verifyPlan(input: PlanDraft, facts: FactsProvider, now = new Date().toISOString()): Promise<VerificationReport> {
  const draft: PlanDraft = structuredClone(input);
  const fixes: string[] = [];
  let rounds = 0;
  let lastIssues: Issue[] = [];
  let timeline = await buildTimeline(draft, facts);

  while (rounds < RULES.maxRounds) {
    rounds++;
    timeline = await buildTimeline(draft, facts);
    const issues: Issue[] = [];

    for (const stop of timeline.stops) {
      const checks: Check[] = [];
      const f = await facts.stopFacts(stop, stop.plannedStart, stop.plannedEnd);
      const idx = stop.seq;

      if (!f.exists) {
        issues.push({ stopSeq: idx, code: 'not_found', message: `${stop.name} could not be found on Google Maps`, fix: swapFix(idx, 'closed', facts) });
        continue;
      }
      if (f.openForWindow === false) {
        issues.push({ stopSeq: idx, code: 'closed', message: `${stop.name} is not open ${dohaClock(stop.plannedStart)}–${dohaClock(stop.plannedEnd)}`, fix: swapFix(idx, 'closed', facts) });
      } else if (f.openForWindow === null) {
        checks.push({ key: 'hours', label: 'Hours', value: 'Not confirmed', note: 'Check before you go', status: 'warn', kind: 'estimate', icon: 'clock' });
      } else {
        checks.push({ key: 'hours', label: 'Open', value: f.closesAt ? `Until ${f.closesAt}` : 'Open then', note: 'Google Maps', status: 'good', kind: 'live', icon: 'clock', source: 'Google Maps' });
      }

      if (FOOD.has(stop.category ?? '') && f.rating !== undefined) {
        const okRating = f.rating >= RULES.minRating && (f.ratingCount ?? 0) >= RULES.minRatingCount;
        if (!okRating) {
          issues.push({ stopSeq: idx, code: 'low_rating', message: `${stop.name} is rated ${f.rating} (${f.ratingCount ?? 0} reviews)`, fix: swapFix(idx, 'rating', facts) });
        } else {
          checks.push({ key: 'rating', label: 'Rating', value: `${f.rating.toFixed(1)} stars`, note: `${f.ratingCount} reviews · Google Maps`, status: 'good', kind: 'live', icon: 'star', source: 'Google Maps' });
        }
      }

      const outdoor = !stop.indoor && !stop.shaded;
      if (f.feelsLikeC !== undefined) {
        if (outdoor && f.feelsLikeC >= RULES.heatFeelsLikeC) {
          issues.push({ stopSeq: idx, code: 'heat', message: `Feels like ${Math.round(f.feelsLikeC)}°C at ${stop.name}`, fix: swapFix(idx, 'heat', facts) });
        } else {
          checks.push({ key: 'weather', label: 'Weather', value: `${Math.round(f.tempC ?? f.feelsLikeC)}°C`, note: `Feels like ${Math.round(f.feelsLikeC)}°C${f.windKph !== undefined ? ` · wind ${Math.round(f.windKph)} km/h` : ''}`, status: 'good', kind: 'forecast', icon: 'sun', source: 'Google Weather' });
        }
      }
      if (outdoor && (f.rainProb ?? 0) >= RULES.rainWarnProb) {
        checks.push({ key: 'rain', label: 'Rain', value: `${f.rainProb}% chance`, status: 'warn', kind: 'forecast', icon: 'wind', source: 'Google Weather' });
      }

      if (stop.fixedStart) {
        const late = diffMin(stop.plannedStart, stop.fixedStart);
        if (late > RULES.eventLateToleranceMin) {
          issues.push({ stopSeq: idx, code: 'late_for_event', message: `Would reach ${stop.name} ${late} min late`, fix: shortenBeforeFix(idx, late) });
        } else {
          checks.push({ key: 'event', label: 'Starts', value: dohaClock(stop.fixedStart), status: 'good', kind: 'verified', icon: 'cal' });
        }
      }
      stop.checks = checks;
    }

    const cost = timeline.stops.reduce((s, x) => s + (x.estCostQarPp ?? 0), 0);
    if (draft.budgetQarPp && cost > draft.budgetQarPp * RULES.budgetTolerance) {
      issues.push({ stopSeq: null, code: 'over_budget', message: `About QAR ${cost} each, over the QAR ${draft.budgetQarPp} budget`, fix: budgetFix(facts) });
    }

    lastIssues = issues;
    if (!issues.length) break;

    let fixedAny = false;
    // apply from the last stop backwards so removals do not shift indexes of pending fixes
    const ordered = [...issues].sort((a, b) => (b.stopSeq ?? -1) - (a.stopSeq ?? -1));
    for (const issue of ordered) {
      if (!issue.fix) continue;
      const msg = await issue.fix(draft);
      if (msg) { fixes.push(msg); fixedAny = true; }
    }
    if (!fixedAny) break;
  }

  if (lastIssues.length && rounds >= RULES.maxRounds) {
    // re-check the final state once more so the report matches the plan we return
    timeline = await buildTimeline(draft, facts);
  }
  const last = timeline.stops[timeline.stops.length - 1];
  return {
    ok: lastIssues.length === 0,
    rounds,
    stops: timeline.stops,
    issues: lastIssues.map(({ stopSeq, code, message }) => ({ stopSeq, code, message })),
    fixes,
    totals: {
      costQarPp: timeline.stops.reduce((s, x) => s + (x.estCostQarPp ?? 0), 0),
      travelMin: timeline.travelMin,
      endAt: last ? last.plannedEnd : draft.startAt,
    },
    checkedAt: now,
  };
}

function swapFix(seq: number, reason: 'closed' | 'heat' | 'rating' | 'budget', facts: FactsProvider) {
  return async (d: PlanDraft) => {
    const stop = d.stops[seq];
    if (!stop) return null;
    const used = new Set(d.stops.map((s) => s.googlePlaceId ?? s.name));
    const alts = (await facts.alternatives(stop, reason, stop)).filter((a) => !used.has(a.googlePlaceId ?? a.name));
    if (!alts.length) {
      if (d.stops.length > 1 && reason !== 'rating') { d.stops.splice(seq, 1); return `Removed ${stop.name} (${reason}), no good alternative nearby`; }
      return null;
    }
    d.stops[seq] = { ...alts[0], fixedStart: stop.fixedStart };
    return `Swapped ${stop.name} for ${alts[0].name} (${reason})`;
  };
}

function shortenBeforeFix(seq: number, lateMin: number) {
  return async (d: PlanDraft) => {
    // shorten the longest flexible stop before the event; never below 30 min
    let best = -1;
    for (let i = 0; i < seq; i++) if (!d.stops[i].fixedStart && (best < 0 || d.stops[i].visitMin > d.stops[best].visitMin)) best = i;
    if (best < 0) return null;
    const s = d.stops[best];
    const cut = Math.min(lateMin + 10, s.visitMin - 30);
    if (cut <= 0) { d.stops.splice(best, 1); return `Removed ${s.name} to reach the event on time`; }
    s.visitMin -= cut;
    return `Shortened ${s.name} by ${cut} min to reach the event on time`;
  };
}

function budgetFix(facts: FactsProvider) {
  return async (d: PlanDraft) => {
    let idx = -1;
    d.stops.forEach((s, i) => { if (!s.fixedStart && (idx < 0 || (s.estCostQarPp ?? 0) > (d.stops[idx].estCostQarPp ?? 0))) idx = i; });
    if (idx < 0) return null;
    const pricey = d.stops[idx];
    const alts = (await facts.alternatives(pricey, 'budget', pricey)).filter((a) => (a.estCostQarPp ?? 0) < (pricey.estCostQarPp ?? 0));
    if (!alts.length) return null;
    d.stops[idx] = alts[0];
    return `Swapped ${pricey.name} for cheaper ${alts[0].name}`;
  };
}

/** Plan-level checks shown on the "Plan created" card */
export function summaryChecks(r: VerificationReport, budgetPp?: number): Check[] {
  const out: Check[] = [
    { key: 'stops', label: 'Stops', value: `${r.stops.length} places`, note: `Ends ${dohaClock(r.totals.endAt)}`, status: 'good', kind: 'estimate', icon: 'pin' },
    { key: 'travel', label: 'Travel', value: `${r.totals.travelMin} min total`, note: 'Live traffic, re-checked before you leave', status: 'good', kind: 'live', icon: 'car', source: 'Google Maps' },
  ];
  if (budgetPp) out.push({ key: 'cost', label: 'Cost', value: `~QAR ${r.totals.costQarPp} each`, note: `Budget QAR ${budgetPp}`, status: r.totals.costQarPp <= budgetPp ? 'good' : 'warn', kind: 'estimate', icon: 'wallet' });
  return out;
}

export { addMin };
export type { StopInput };
