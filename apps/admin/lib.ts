'use client';
// Admin client for the self-hosted Wayla API. Admin login = email + password (role checked on every call by the server).

export const API = (process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:8080').replace(/\/$/, '');
const KEY = 'wayla_admin_session';

export interface AdminSession { accessToken: string; refreshToken: string; user: { id: string; email: string | null; role: string } }

export const getSession = (): AdminSession | null => {
  if (typeof window === 'undefined') return null;
  try { return JSON.parse(sessionStorage.getItem(KEY) ?? 'null'); } catch { return null; }
};
const setSession = (s: AdminSession | null) => (s ? sessionStorage.setItem(KEY, JSON.stringify(s)) : sessionStorage.removeItem(KEY));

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
  let { res, json } = await raw(path, method, body, s.accessToken);
  if (res.status === 401) {
    const r = await raw('/auth/refresh', 'POST', { refreshToken: s.refreshToken });
    if (!r.res.ok) { setSession(null); location.reload(); throw new Error('Session expired'); }
    s = r.json as AdminSession;
    setSession(s);
    ({ res, json } = await raw(path, method, body, s.accessToken));
  }
  if (!res.ok) throw new Error(json.message ?? json.error ?? `HTTP ${res.status}`);
  return json as T;
}

export const fmt = (iso?: string | null) => (iso ? new Date(iso).toLocaleString('en-GB', { timeZone: 'Asia/Qatar', dateStyle: 'medium', timeStyle: 'short' }) : '');
