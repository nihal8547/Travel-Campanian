import { supabase } from './supabase';
import { SUPABASE_URL } from './config';

export class ApiError extends Error { constructor(public code: string, public status: number, msg?: string) { super(msg ?? code); } }

async function call<T>(fn: string, init: { method?: 'GET' | 'POST'; body?: unknown; query?: Record<string, string | undefined> } = {}): Promise<T> {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  const qs = init.query ? '?' + new URLSearchParams(Object.entries(init.query).filter(([, v]) => v !== undefined) as [string, string][]).toString() : '';
  const res = await fetch(`${SUPABASE_URL}/functions/v1/${fn}${qs}`, {
    method: init.method ?? (init.body ? 'POST' : 'GET'),
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: init.body ? JSON.stringify(init.body) : undefined,
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(json.error ?? 'network', res.status, json.message);
  return json as T;
}

export type CheckStatus = 'good' | 'warn' | 'bad';
export interface Check { key: string; label: string; value: string; note?: string; status: CheckStatus; kind: 'verified' | 'live' | 'forecast' | 'estimate'; icon: string; source?: string }
export type Card =
  | { type: 'checks'; title: string; rows: Check[]; source: string; actions?: { label: string; url: string }[] }
  | { type: 'places'; items: { placeId: string; name: string; category: string; rating?: number; ratingCount?: number; costQarPp?: number; openNow?: boolean; photoUrl?: string | null; photoBy?: string }[] }
  | { type: 'map'; from: string; to: string; minutes: number; km: number; traffic: string; points: { lat: number; lng: number }[] }
  | { type: 'plan'; planId: string; title: string; status: string; stops: { name: string; time: string; checks: Check[] }[]; summary: Check[]; fixes: string[]; issues: string[]; rounds: number };
export interface Reply { text: string; cards: Card[]; sources: { title: string; uri: string }[]; searchSuggestionsHtml: string | null; steps: { thought: number; liveChecks: number }; aiGenerated: boolean }

export interface Stop { seq: number; name: string; lat: number; lng: number; plannedStart: string; plannedEnd: string; leaveBy?: string; status: 'pending' | 'arrived' | 'covered' | 'skipped'; checks: Check[]; travelMinFromPrev: number }
export interface ReplanOpt { id: 'extend' | 'leave_now' | 'skip_next' | 'swap_nearby'; title: string; summary: string; dropped: string[] }
export interface PingResult { signal: { type: string; seq?: number }; prompt?: string; options?: ReplanOpt[]; stops: Stop[]; progress: { done: number; total: number; label: string }; done?: boolean }

export const api = {
  chat: (b: { sessionId?: string; message: string; location?: { lat: number; lng: number }; locale?: string }) => call<{ sessionId: string; messageId?: string; reply: Reply }>('wayla-chat', { body: b }),
  transcribe: (b: { audioBase64: string; mimeType: string; locale?: string }) => call<{ text: string }>('transcribe', { body: b }),
  plan: (action: 'approve' | 'reverify' | 'cancel', planId: string) => call<{ ok: boolean; approved?: boolean }>('plan', { body: { action, planId } }),
  tripStart: (planId: string) => call<{ tripId: string; stops: Stop[] }>('trip', { body: { action: 'start', planId } }),
  tripPing: (lat: number, lng: number, accuracyM?: number) => call<PingResult>('trip', { body: { action: 'ping', lat, lng, accuracyM } }),
  tripDecide: (optionId: string) => call<{ changeId: number; stops: Stop[]; dropped: string[] }>('trip', { body: { action: 'decide', optionId } }),
  tripUndo: (changeId: number) => call<{ stops: Stop[] }>('trip', { body: { action: 'undo', changeId } }),
  tripEnd: () => call<{ ok: boolean }>('trip', { body: { action: 'end' } }),
  flights: (to: string, month: string, direct = false) => call<{ fares: { airline: string; departAt: string; priceQar: number; transfers: number; durationMin?: number; bookingUrl: string }[]; byDay: Record<string, number>; disclaimer: string; destination: string }>('flights', { query: { to, month, direct: direct ? '1' : undefined } }),
  offers: (q?: string, category?: string, web = false) => call<{ verified: { id: string; title: string; merchant_name: string; discount_text?: string; ends_at: string; url?: string; source_type: string }[]; web: { title: string; merchant: string; detail: string; url: string }[]; webLabel: string; searchSuggestionsHtml: string | null }>('offers', { query: { q, category, web: web ? '1' : undefined } }),
  place: (id: string, lang = 'en') => call<{ name: string; address?: string; rating?: number; ratingCount?: number; openNow?: boolean; hours: string[]; mapsUrl?: string; summary?: string; costQarPp?: number; photos: { url: string; by?: string }[]; location?: { latitude: number; longitude: number } }>('place-details', { query: { id, lang } }),
  account: (action: 'export' | 'delete') => call<Record<string, unknown>>('account', { body: { action } }),
};
