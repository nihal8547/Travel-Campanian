import { createClient, type SupabaseClient, type User } from 'npm:@supabase/supabase-js@2';
import { env } from './env.ts';

export const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-cron-secret',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
};

export class HttpError extends Error {
  constructor(public status: number, public code: string, message?: string) { super(message ?? code); }
}

export const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

/** Service-role client: bypasses RLS, only used server-side after we checked who the caller is */
export const admin = (): SupabaseClient => createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'), { auth: { persistSession: false } });

export async function requireUser(req: Request): Promise<User> {
  const token = req.headers.get('Authorization')?.replace('Bearer ', '');
  if (!token) throw new HttpError(401, 'unauthorized');
  const { data, error } = await admin().auth.getUser(token);
  if (error || !data.user) throw new HttpError(401, 'unauthorized');
  return data.user;
}

export async function requireAdmin(req: Request): Promise<User> {
  const user = await requireUser(req);
  const { data } = await admin().from('admins').select('user_id').eq('user_id', user.id).maybeSingle();
  if (!data) throw new HttpError(403, 'admin_only');
  return user;
}

export function requireCron(req: Request) {
  if (req.headers.get('x-cron-secret') !== env('CRON_SECRET')) throw new HttpError(401, 'cron_only');
}

export async function rateLimit(userId: string, bucket: string, windowS: number, max: number) {
  const { data, error } = await admin().rpc('hit_rate_limit', { p_user: userId, p_bucket: bucket, p_window_s: windowS, p_max: max });
  if (error) throw error;
  if (!data) throw new HttpError(429, 'rate_limited', 'Too many requests, try again soon');
}

export async function readJson<T>(req: Request): Promise<T> {
  try { return (await req.json()) as T; } catch { throw new HttpError(400, 'bad_json'); }
}

/** Wrap a handler with CORS, JSON errors and logging (no personal data in logs). */
export function serve(handler: (req: Request) => Promise<Response>) {
  Deno.serve(async (req) => {
    if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
    try {
      return await handler(req);
    } catch (e) {
      if (e instanceof HttpError) return json({ error: e.code, message: e.message }, e.status);
      console.error(JSON.stringify({ fn: new URL(req.url).pathname, error: String(e) }));
      return json({ error: 'server_error' }, 500);
    }
  });
}

/** Short cache for non-Google data only (Google Maps content must not be cached). */
export async function cached<T>(key: string, ttlS: number, load: () => Promise<T>): Promise<T> {
  const db = admin();
  const { data } = await db.from('api_cache').select('value, expires_at').eq('key', key).maybeSingle();
  if (data && new Date(data.expires_at) > new Date()) return data.value as T;
  const value = await load();
  await db.from('api_cache').upsert({ key, value, expires_at: new Date(Date.now() + ttlS * 1000).toISOString() });
  return value;
}
