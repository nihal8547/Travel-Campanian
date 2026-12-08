// Pure planner types. No Deno or Node APIs here so the same code runs in edge functions and unit tests.

export type CheckStatus = 'good' | 'warn' | 'bad';
/** How sure we are: verified = our team or official source, live = fetched now, forecast, estimate */
export type CheckKind = 'verified' | 'live' | 'forecast' | 'estimate';
export type CheckIcon = 'sun' | 'car' | 'wallet' | 'star' | 'clock' | 'wind' | 'pin' | 'bowl' | 'cal' | 'ticket' | 'train' | 'plane' | 'tag' | 'bag' | 'bell';

export interface Check {
  key: string;
  label: string;
  value: string;
  note?: string;
  status: CheckStatus;
  kind: CheckKind;
  icon: CheckIcon;
  source?: string;
}

export interface LatLng { lat: number; lng: number }

export interface StopInput {
  name: string;
  lat: number;
  lng: number;
  placeId?: string;
  eventId?: string;
  googlePlaceId?: string;
  category?: string;
  indoor?: boolean;
  shaded?: boolean;
  visitMin: number;
  /** Fixed start (events). Otherwise scheduled after travel. */
  fixedStart?: string;
  estCostQarPp?: number;
}

export interface ScheduledStop extends StopInput {
  seq: number;
  plannedStart: string; // ISO
  plannedEnd: string;
  leaveBy?: string; // when to leave this stop to reach the next on time
  travelMinFromPrev: number;
  status: 'pending' | 'arrived' | 'covered' | 'skipped';
  arrivedAt?: string;
  coveredAt?: string;
  checks: Check[];
}

export interface PlanDraft {
  title: string;
  date: string; // YYYY-MM-DD (Doha)
  startAt: string; // ISO
  origin: LatLng;
  partySize: number;
  budgetQarPp?: number;
  transport: 'car' | 'metro' | 'taxi' | 'walk' | 'mixed';
  stops: StopInput[];
}

/** Facts the verifier needs; provided by live providers (or fakes in tests). */
export interface StopFacts {
  exists: boolean;
  /** null = unknown hours */
  openForWindow: boolean | null;
  opensAt?: string; // HH:mm local, when known
  closesAt?: string;
  rating?: number;
  ratingCount?: number;
  feelsLikeC?: number;
  tempC?: number;
  windKph?: number;
  rainProb?: number;
  priceLevelQarPp?: number;
}

export interface FactsProvider {
  travelMinutes(from: LatLng, to: LatLng, departAt: string, mode: PlanDraft['transport']): Promise<{ minutes: number; trafficLevel: 'clear' | 'moderate' | 'heavy' | 'unknown'; distanceKm: number }>;
  stopFacts(stop: StopInput, start: string, end: string): Promise<StopFacts>;
  /** Alternatives for a failing stop, closest first */
  alternatives(stop: StopInput, reason: 'closed' | 'heat' | 'rating' | 'budget', around: LatLng): Promise<StopInput[]>;
}

export interface VerificationReport {
  ok: boolean;
  rounds: number;
  stops: ScheduledStop[];
  issues: { stopSeq: number | null; code: string; message: string }[];
  fixes: string[];
  totals: { costQarPp: number; travelMin: number; endAt: string };
  checkedAt: string;
}

export type TripSignal =
  | { type: 'arrived'; seq: number }
  | { type: 'covered'; seq: number }
  | { type: 'overstay'; seq: number; overMin: number }
  | { type: 'missed_leave'; seq: number; lateMin: number }
  | { type: 'none' };

export interface ReplanOption {
  id: 'extend' | 'leave_now' | 'skip_next' | 'swap_nearby';
  title: string;
  summary: string;
  stops: ScheduledStop[];
  dropped: string[];
}
