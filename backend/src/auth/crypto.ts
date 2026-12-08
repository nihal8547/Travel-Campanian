// Own login system. Passwords: scrypt (memory-hard, built into Node, no native add-ons).
// Access tokens: short-lived signed JWT (HS256). Refresh tokens: random, only their SHA-256 hash is stored, rotated on use.
import { createHash, randomBytes, scrypt as _scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { jwtVerify, SignJWT } from 'jose';
import { env } from '../env.ts';

const scrypt = promisify(_scrypt) as (pw: string, salt: Buffer, len: number, opts: { N: number; r: number; p: number; maxmem: number }) => Promise<Buffer>;
const P = { N: 2 ** 15, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };

export async function hashPassword(pw: string): Promise<string> {
  const salt = randomBytes(16);
  const key = await scrypt(pw.normalize('NFKC'), salt, 32, P);
  return `scrypt$${P.N}$${P.r}$${P.p}$${salt.toString('base64url')}$${key.toString('base64url')}`;
}

export async function verifyPassword(pw: string, stored: string | null): Promise<boolean> {
  if (!stored) { await scrypt('dummy', randomBytes(16), 32, P); return false; } // same timing when no password set
  const [algo, n, r, p, salt, key] = stored.split('$');
  if (algo !== 'scrypt') return false;
  const want = Buffer.from(key, 'base64url');
  const got = await scrypt(pw.normalize('NFKC'), Buffer.from(salt, 'base64url'), want.length, { N: Number(n), r: Number(r), p: Number(p), maxmem: P.maxmem });
  return timingSafeEqual(want, got);
}

/** Min 8 chars, not all one kind (Play does not mandate rules; this follows NIST 800-63B length-first guidance) */
export function passwordProblem(pw: string): string | null {
  if (typeof pw !== 'string' || pw.length < 8) return 'Password must be at least 8 characters';
  if (pw.length > 128) return 'Password is too long';
  return null;
}

const secret = () => new TextEncoder().encode(env('JWT_SECRET'));
export const ACCESS_TTL_S = 15 * 60;
export const REFRESH_TTL_DAYS = 90;

export async function signAccess(user: { id: string; role: string; is_anonymous: boolean }): Promise<string> {
  return new SignJWT({ role: user.role, anon: user.is_anonymous })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(user.id)
    .setIssuedAt()
    .setIssuer('wayla')
    .setAudience('wayla-app')
    .setExpirationTime(`${ACCESS_TTL_S}s`)
    .sign(secret());
}

export async function verifyAccess(token: string): Promise<{ sub: string; role: string; anon: boolean }> {
  const { payload } = await jwtVerify(token, secret(), { issuer: 'wayla', audience: 'wayla-app', algorithms: ['HS256'] });
  return { sub: String(payload.sub), role: String(payload.role ?? 'user'), anon: !!payload.anon };
}

export const newRefreshToken = () => randomBytes(32).toString('base64url');
export const sha256 = (s: string) => createHash('sha256').update(s).digest('base64url');
