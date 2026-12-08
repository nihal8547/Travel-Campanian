'use client';
// Admin client for the self-hosted Wayla API. Admin login = email + password (role checked on every call by the server).

export const API = (process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:8080').replace(/\/$/, '');
const KEY = 'wayla_admin_session';

export interface AdminSession { accessToken: string; refreshToken: string; expiresIn?: number; expiresAt?: number; user: { id: string; email: string | null; role: string } }

export const getSession = (): AdminSession | null => {
  if (typeof window === 'undefined') return null;
  try { return JSON.parse(sessionStorage.getItem(KEY) ?? 'null'); } catch { return null; }
};
const setSession = (s: AdminSession | null) => {
  if (!s) return sessionStorage.removeItem(KEY);
  if (s.expiresIn) s.expiresAt = Date.now() + (s.expiresIn - 60) * 1000;
  sessionStorage.setItem(KEY, JSON.stringify(s));
};

let refreshing: Promise<AdminSession | null> | null = null;
async function refresh(s: AdminSession): Promise<AdminSession | null> {
  refreshing ??= raw('/auth/refresh', 'POST', { refreshToken: s.refreshToken })
    .then(({ res, json }) => { if (!res.ok) { setSession(null); return null; } setSession(json); return json as AdminSession; })
    .finally(() => { refreshing = null; });
  return refreshing;
}

async function raw(path: string, method: string, body: unknown, token?: string) {
  const res = await fetch(`${API}${path}`, {
    method,
    headers: { ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const json = await res.json().catch(() => ({}));
  return { res, json };
}

export async function login(email: string, password: string): Promise<AdminSession> {
  const { res, json } = await raw('/auth/login', 'POST', { email, password, device: 'admin-panel' });
  if (!res.ok) throw new Error(json.message ?? 'Login failed');
  setSession(json);
  return json;
}

export async function logout() {
  const s = getSession();
  if (s) await raw('/auth/logout', 'POST', { refreshToken: s.refreshToken }).catch(() => {});
  setSession(null);
}

/** Call the API as the signed-in admin; refreshes the short-lived token once on 401. */
export async function api<T>(path: string, method: 'GET' | 'POST' | 'PATCH' | 'DELETE' = 'GET', body?: unknown): Promise<T> {
  let s = getSession();
  if (!s) throw new Error('Signed out');
  // refresh a few seconds before the 15-minute login token runs out, so calls do not fail first
  if (!s.expiresAt || s.expiresAt < Date.now()) s = (await refresh(s)) ?? s;
  let { res, json } = await raw(path, method, body, s.accessToken);
  if (res.status === 401) {
    const n = await refresh(s);
    if (!n) { location.reload(); throw new Error('Session expired, please sign in again'); }
    ({ res, json } = await raw(path, method, body, n.accessToken));
  }
  if (!res.ok) throw new Error(json.message && json.message !== json.error ? json.message : json.error === 'server_error' ? 'Server error. On the VPS run: docker compose logs --tail 50 api' : json.error ?? `HTTP ${res.status}`);
  return json as T;
}

export const fmt = (iso?: string | null) => (iso ? new Date(iso).toLocaleString('en-GB', { timeZone: 'Asia/Qatar', dateStyle: 'medium', timeStyle: 'short' }) : '');
