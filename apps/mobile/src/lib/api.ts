import { API_URL } from './config';
import { getToken } from './auth';
import { fetch as streamFetch } from 'expo/fetch';

export class ApiError extends Error {
  code: string;
  status: number;
  constructor(code: string, status: number, msg?: string) { super(msg ?? code); this.code = code; this.status = status; }
}

type Method = 'GET' | 'POST' | 'PATCH' | 'DELETE';
export async function call<T>(path: string, init: { method?: Method; body?: unknown; query?: Record<string, string | undefined> } = {}): Promise<T> {
  if (!API_URL) throw new ApiError('no_server', 0, 'Server address is not set');
  const qs = init.query ? '?' + new URLSearchParams(Object.entries(init.query).filter(([, v]) => v !== undefined) as [string, string][]).toString() : '';
  const send = async (token: string) => fetch(`${API_URL}${path}${qs}`, {
    method: init.method ?? (init.body !== undefined ? 'POST' : 'GET'),
    headers: { ...(init.body !== undefined ? { 'Content-Type': 'application/json' } : {}), Authorization: `Bearer ${token}` },
    body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
  });
  let res = await send(await getToken());
  if (res.status === 401) res = await send(await getToken(true)); // access token expired: refresh once
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(json.error ?? 'network', res.status, json.message);
  return json as T;
}

export type ChatEvent =
  | { type: 'session'; sessionId: string }
  | { type: 'status'; text: string }
  | { type: 'card'; card: Card }
  | { type: 'delta'; text: string }
  | { type: 'reset' }
  | { type: 'done'; sessionId: string; messageId?: string; reply: Reply }
  | { type: 'error'; error: string; message?: string };

/** Live Wayla answer: calls onEvent for each status line, card and text piece as the server sends them. */
export async function chatStream(body: { sessionId?: string; message: string; location?: { lat: number; lng: number }; locale?: string }, onEvent: (e: ChatEvent) => void, signal?: AbortSignal): Promise<{ sessionId: string; messageId?: string; reply: Reply }> {
  if (!API_URL) throw new ApiError('no_server', 0, 'Server address is not set');
  const send = async (token: string) => streamFetch(`${API_URL}/chat/stream`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/x-ndjson', Authorization: `Bearer ${token}` }, body: JSON.stringify(body), signal,
  });
  let res = await send(await getToken());
  if (res.status === 401) res = await send(await getToken(true));
  if (!res.ok) { const j = await res.json().catch(() => ({})) as { error?: string; message?: string }; throw new ApiError(j.error ?? 'network', res.status, j.message); }
  let done: { sessionId: string; messageId?: string; reply: Reply } | undefined;
  let failed: ApiError | undefined;
  const handle = (line: string) => {
    if (!line.trim()) return;
    let e: ChatEvent;
    try { e = JSON.parse(line); } catch { return; }
    if (e.type === 'status' && !e.text) return; // keep-alive
    if (e.type === 'done') done = { sessionId: e.sessionId, messageId: e.messageId, reply: e.reply };
    if (e.type === 'error') failed = new ApiError(e.error, 500, e.message);
    onEvent(e);
  };
  const reader = res.body?.getReader();
  if (!reader) { for (const l of (await res.text()).split('\n')) handle(l); } else {
    const dec = new TextDecoder();
    let buf = '';
    for (;;) {
      const { done: end, value } = await reader.read();
      if (end) break;
      buf += dec.decode(value, { stream: true });
      let i;
      while ((i = buf.indexOf('\n')) >= 0) { handle(buf.slice(0, i)); buf = buf.slice(i + 1); }
    }
    handle(buf);
  }
  if (failed) throw failed;
  if (!done) throw new ApiError('network', 0, 'Connection closed');
  return done;
}

export type CheckStatus = 'good' | 'warn' | 'bad';
export interface Check { key: string; label: string; value: string; note?: string; status: CheckStatus; kind: 'verified' | 'live' | 'forecast' | 'estimate'; icon: string; source?: string }
export type Card =
  | { type: 'checks'; title: string; rows: Check[]; source: string; actions?: { label: string; url: string }[] }
  | { type: 'places'; items: { placeId: string; name: string; category: string; rating?: number; ratingCount?: number; costQarPp?: number; openNow?: boolean; photoUrl?: string | null; photoBy?: string }[] }
  | { type: 'map'; from: string; to: string; minutes: number; km: number; traffic: string; live?: boolean; points: { lat: number; lng: number }[] }
  | { type: 'plan'; planId: string; title: string; status: string; stops: { name: string; time: string; checks: Check[] }[]; summary: Check[]; fixes: string[]; issues: string[]; rounds: number };
export interface Reply { text: string; cards: Card[]; sources: { title: string; uri: string }[]; searchSuggestionsHtml: string | null; steps: { thought: number; liveChecks: number }; aiGenerated: boolean; suggestions?: string[]; guestLeft?: number | null }

export interface Stop { seq: number; name: string; lat: number; lng: number; plannedStart: string; plannedEnd: string; leaveBy?: string; status: 'pending' | 'arrived' | 'covered' | 'skipped'; checks: Check[]; travelMinFromPrev: number }
export interface ReplanOpt { id: 'extend' | 'leave_now' | 'skip_next' | 'swap_nearby'; title: string; summary: string; dropped: string[] }
export interface PingResult { signal: { type: string; seq?: number }; prompt?: string; options?: ReplanOpt[]; stops: Stop[]; progress: { done: number; total: number; label: string }; done?: boolean }

export const api = {
  chat: (b: { sessionId?: string; message: string; location?: { lat: number; lng: number }; locale?: string }) => call<{ sessionId: string; messageId?: string; reply: Reply }>('/chat', { body: b }),
  transcribe: (b: { audioBase64: string; mimeType: string; locale?: string }) => call<{ text: string }>('/transcribe', { body: b }),
  plan: (action: 'approve' | 'reverify' | 'cancel', planId: string) => call<{ ok: boolean; approved?: boolean }>('/plan', { body: { action, planId } }),
  tripStart: (planId: string) => call<{ tripId: string; stops: Stop[] }>('/trip', { body: { action: 'start', planId } }),
  tripPing: (lat: number, lng: number, accuracyM?: number) => call<PingResult>('/trip', { body: { action: 'ping', lat, lng, accuracyM } }),
  tripDecide: (optionId: string) => call<{ changeId: number; stops: Stop[]; dropped: string[] }>('/trip', { body: { action: 'decide', optionId } }),
  tripUndo: (changeId: number) => call<{ stops: Stop[] }>('/trip', { body: { action: 'undo', changeId } }),
  tripEnd: () => call<{ ok: boolean }>('/trip', { body: { action: 'end' } }),
  flights: (to: string, month: string, direct = false) => call<{ fares: { airline: string; departAt: string; priceQar: number; transfers: number; durationMin?: number; bookingUrl: string }[]; byDay: Record<string, number>; disclaimer: string; destination: string }>('/flights', { query: { to, month, direct: direct ? '1' : undefined } }),
  offers: (q?: string, category?: string, web = false) => call<{ verified: { id: string; title: string; merchant_name: string; discount_text?: string; ends_at: string; url?: string; source_type: string }[]; found?: { id: string; title: string; merchant_name: string; discount_text?: string; ends_at: string; url?: string; source_url?: string }[]; web: { title: string; merchant: string; detail: string; url: string }[]; webLabel: string; searchSuggestionsHtml: string | null }>('/offers', { query: { q, category, web: web ? '1' : undefined } }),
  place: (id: string, lang = 'en') => call<{ name: string; address?: string; rating?: number; ratingCount?: number; openNow?: boolean; hours: string[]; mapsUrl?: string; summary?: string; costQarPp?: number; photos: { url: string; by?: string }[]; location?: { latitude: number; longitude: number } }>(`/places/${encodeURIComponent(id)}`, { query: { lang } }),
  exportData: () => call<Record<string, unknown>>('/me/export'),
  deleteAccount: () => call<{ deleted: boolean }>('/me', { method: 'DELETE' }),
  areas: () => call<{ id: number; name_en: string; name_ar: string }[]>('/areas'),
  events: (from: string, to: string) => call<{ id: string; title_en: string; category: string; venue_name: string; starts_at: string; is_free: boolean; price_min_qar: number | null; ticket_url: string | null; nearest_metro: string | null; source_name: string; source_url?: string; verified?: boolean }[]>('/events', { query: { from, to } }),
  planDetail: (id: string) => call<{ title: string; status: string; plan_date: string; verify_rounds: number; stops: { seq: number; name: string; planned_start: string; planned_end: string; checks: Check[] }[] }>(`/plans/${id}`),
  plans: () => call<{ id: string; title: string; status: string; plan_date: string; created_at: string; stop_count: number; first_stops: string[] }[]>('/plans'),
  chats: () => call<{ id: string; title: string | null; created_at: string; last_at: string | null; message_count: number }[]>('/chats'),
  chatDetail: (id: string) => call<{ id: string; messages: { id: string; role: 'user' | 'assistant'; text: string; payload: Partial<Reply>; created_at: string }[] }>(`/chats/${id}`),
  tripCurrent: () => call<{ active: boolean; plan: { id: string; title: string } | null; stops: Stop[] }>('/trip/current'),
  report: (b: { targetType: 'ai_reply' | 'place' | 'event' | 'offer'; targetId: string; reason: string; details?: string }) => call<{ ok: boolean }>('/reports', { body: b }),
  pushToken: (token: string, platform: string) => call<{ ok: boolean }>('/me/push-token', { body: { token, platform } }),
  notifications: () => call<{ items: { id: number; kind: string; title: string; body: string; data: Record<string, unknown>; read_at: string | null; sent_at: string }[]; unread: number }>('/me/notifications'),
  markNotificationsRead: () => call<{ ok: boolean }>('/me/notifications/read', { body: {} }),
};
