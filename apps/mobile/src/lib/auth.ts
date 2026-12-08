// Own login (no Firebase / Supabase). The app starts with an anonymous account; email + password is optional.
// Refresh token lives in the phone's secure keystore (expo-secure-store); the short-lived access token stays in memory.
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import { API_URL } from './config';

const KEY = 'wayla.refresh';
export interface AuthUser { id: string; email: string | null; isAnonymous: boolean; role: string }
interface Tokens { accessToken: string; refreshToken: string; expiresIn: number; user: AuthUser }

let access: { token: string; exp: number } | null = null;
let user: AuthUser | null = null;
let refreshing: Promise<string | null> | null = null;
const listeners = new Set<(u: AuthUser | null) => void>();

const store = {
  get: () => (Platform.OS === 'web' ? Promise.resolve(globalThis.localStorage?.getItem(KEY) ?? null) : SecureStore.getItemAsync(KEY)),
  set: (v: string) => (Platform.OS === 'web' ? Promise.resolve(globalThis.localStorage?.setItem(KEY, v)) : SecureStore.setItemAsync(KEY, v)),
  del: () => (Platform.OS === 'web' ? Promise.resolve(globalThis.localStorage?.removeItem(KEY)) : SecureStore.deleteItemAsync(KEY)),
};

export class AuthError extends Error { code: string; constructor(code: string, msg?: string) { super(msg ?? code); this.code = code; } }

async function post(path: string, body: unknown, token?: string): Promise<Tokens> {
  if (!API_URL) throw new AuthError('no_server', 'Server address is not set');
  const res = await fetch(`${API_URL}${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(body) });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new AuthError(json.error ?? 'network', json.message);
  return json as Tokens;
}

async function save(t: Tokens) {
  access = { token: t.accessToken, exp: Date.now() + (t.expiresIn - 30) * 1000 };
  user = t.user;
  await store.set(t.refreshToken);
  listeners.forEach((l) => l(user));
}

export const currentUser = () => user;
export function onAuthChange(fn: (u: AuthUser | null) => void) { listeners.add(fn); return () => { listeners.delete(fn); }; }

/** A valid access token: in memory, refreshed, or a new anonymous account on first launch. */
export async function getToken(force = false): Promise<string> {
  if (!force && access && access.exp > Date.now()) return access.token;
  refreshing ??= (async () => {
    try {
      const rt = await store.get();
      if (rt) {
        try { await save(await post('/auth/refresh', { refreshToken: rt })); return access!.token; } catch (e) {
          if (!(e instanceof AuthError) || e.code === 'network' || e.code === 'rate_limited') throw e; // offline: keep the token for later
          await store.del();
        }
      }
      await save(await post('/auth/anonymous', { device: Platform.OS }));
      return access!.token;
    } finally { refreshing = null; }
  })();
  const t = await refreshing;
  if (!t) throw new AuthError('unauthorized');
  return t;
}

export async function register(d: { name: string; phone: string; email: string; password: string }) { await save(await post('/auth/register', { ...d, device: Platform.OS }, await getToken())); }
/** `email` can also be a mobile number. */
export async function login(email: string, password: string) { await save(await post('/auth/login', { email, password, device: Platform.OS })); }

/** Sign out of this phone. A fresh anonymous account is created on next use. */
export async function signOut() {
  const rt = await store.get();
  if (rt && API_URL) await fetch(`${API_URL}/auth/logout`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ refreshToken: rt }) }).catch(() => {});
  await store.del();
  access = null;
  user = null;
  listeners.forEach((l) => l(null));
}
