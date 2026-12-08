import type { FastifyReply, FastifyRequest } from 'fastify';
import { sql } from './db.ts';
import { verifyAccess } from './auth/crypto.ts';

export class HttpError extends Error {
  status: number;
  code: string;
  constructor(status: number, code: string, message?: string) { super(message ?? code); this.status = status; this.code = code; }
}

export interface AuthUser { id: string; role: string; anon: boolean }

export async function requireUser(req: FastifyRequest): Promise<AuthUser> {
  const h = req.headers.authorization;
  const token = h?.startsWith('Bearer ') ? h.slice(7) : undefined;
  if (!token) throw new HttpError(401, 'unauthorized');
  try {
    const t = await verifyAccess(token);
    return { id: t.sub, role: t.role, anon: t.anon };
  } catch {
    throw new HttpError(401, 'token_expired', 'Session expired, refresh and retry');
  }
}

/** Admin role is re-read from the database on every admin call, so removing an admin works at once. */
export async function requireAdmin(req: FastifyRequest): Promise<AuthUser> {
  const u = await requireUser(req);
  const [row] = await sql`select role from users where id = ${u.id} and disabled_at is null`;
  if (row?.role !== 'admin') throw new HttpError(403, 'admin_only');
  return u;
}

export async function rateLimit(key: string, bucket: string, windowS: number, max: number) {
  const [r] = await sql`select hit_rate_limit(${key}, ${bucket}, ${windowS}, ${max}) as ok`;
  if (!r?.ok) throw new HttpError(429, 'rate_limited', 'Too many requests, try again soon');
}

/** Short cache for non-Google data only (Google Maps content must not be cached). */
export async function cached<T>(key: string, ttlS: number, load: () => Promise<T>): Promise<T> {
  const [hit] = await sql`select value from api_cache where key = ${key} and expires_at > now()`;
  if (hit) return hit.value as T;
  const value = await load();
  await sql`insert into api_cache (key, value, expires_at) values (${key}, ${sql.json(value as never)}, now() + make_interval(secs => ${ttlS}))
    on conflict (key) do update set value = excluded.value, expires_at = excluded.expires_at`;
  return value;
}

export function sendError(e: unknown, req: FastifyRequest, reply: FastifyReply) {
  if (e instanceof HttpError) return reply.code(e.status).send({ error: e.code, message: e.message });
  const fe = e as { statusCode?: number; code?: string; validation?: unknown };
  if (fe?.validation || fe?.code === 'FST_ERR_CTP_INVALID_JSON_BODY' || fe?.statusCode === 400) return reply.code(400).send({ error: 'bad_request' });
  if (fe?.statusCode === 413) return reply.code(413).send({ error: 'too_large' });
  // no personal data in logs
  req.log.error({ route: req.routeOptions?.url, error: String(e) });
  return reply.code(500).send({ error: 'server_error' });
}

export const num = (v: unknown, d?: number) => (typeof v === 'number' && Number.isFinite(v) ? v : typeof v === 'string' && v !== '' && !Number.isNaN(Number(v)) ? Number(v) : d);
export const str = (v: unknown, d = '') => (typeof v === 'string' ? v : d);
export const isUuid = (v: unknown): v is string => typeof v === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
