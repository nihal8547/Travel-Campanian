// Custom auth: anonymous start (no sign-up wall), optional email + password, rotating refresh tokens.
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { sql, type Row } from '../db.ts';
import { HttpError, rateLimit, requireUser, str } from '../http.ts';
import { normalizePhone } from './phone.ts';
import { ACCESS_TTL_S, hashPassword, newRefreshToken, passwordProblem, REFRESH_TTL_DAYS, sha256, signAccess, verifyPassword } from './crypto.ts';

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const ip = (req: FastifyRequest) => `ip:${req.ip}`;


async function issue(user: Row, device?: string, replacing?: string) {
  const refreshToken = newRefreshToken();
  await sql.begin(async (tx) => {
    if (replacing) await tx`update auth_sessions set revoked_at = now() where id = ${replacing}`;
    await tx`insert into auth_sessions (user_id, token_hash, device, expires_at)
      values (${user.id}, ${sha256(refreshToken)}, ${device?.slice(0, 120) ?? null}, now() + make_interval(days => ${REFRESH_TTL_DAYS}))`;
  });
  return {
    accessToken: await signAccess({ id: user.id, role: user.role, is_anonymous: user.is_anonymous }),
    refreshToken,
    expiresIn: ACCESS_TTL_S,
    user: { id: user.id, email: user.email ?? null, isAnonymous: user.is_anonymous, role: user.role },
  };
}

export async function authRoutes(app: FastifyInstance) {
  // First launch: an account without email, so people can try the app with no sign-up form.
  app.post('/auth/anonymous', async (req) => {
    await rateLimit(ip(req), 'anon_signup', 3600, 20);
    const b = (req.body ?? {}) as { device?: string };
    const [user] = await sql`insert into users default values returning id, email, role, is_anonymous`;
    return issue(user, str(b.device));
  });

  // Add email + password to the current anonymous account (keeps plans and chats), or create a new account.
  app.post('/auth/register', async (req) => {
    await rateLimit(ip(req), 'register', 3600, 10);
    const b = (req.body ?? {}) as { email?: string; password?: string; device?: string; name?: string; phone?: string };
    const name = str(b.name).trim().replace(/\s+/g, ' ');
    if (name.length < 2 || name.length > 60) throw new HttpError(400, 'bad_name', 'Please enter your name');
    const phone = normalizePhone(str(b.phone));
    if (!phone) throw new HttpError(400, 'bad_phone', 'Please enter a valid mobile number');
    const email = str(b.email).trim().toLowerCase();
    if (!EMAIL.test(email)) throw new HttpError(400, 'bad_email', 'Please enter a valid email');
    const problem = passwordProblem(str(b.password));
    if (problem) throw new HttpError(400, 'weak_password', problem);
    const [taken] = await sql`select 1 from users where email = ${email}`;
    if (taken) throw new HttpError(409, 'email_taken', 'This email already has an account. Please sign in.');
    const [phoneTaken] = await sql`select 1 from profiles where phone = ${phone}`;
    if (phoneTaken) throw new HttpError(409, 'phone_taken', 'This mobile number already has an account. Please sign in.');
    const hash = await hashPassword(str(b.password));
    let current: { id: string } | undefined;
    if (req.headers.authorization) current = await requireUser(req);
    let user: Row;
    if (current) {
      [user] = await sql`update users set email = ${email}, password_hash = ${hash}, is_anonymous = false
        where id = ${current.id} and is_anonymous and disabled_at is null returning id, email, role, is_anonymous`;
      if (!user) throw new HttpError(409, 'already_registered');
      await sql`update auth_sessions set revoked_at = now() where user_id = ${user.id} and revoked_at is null`;
    } else {
      [user] = await sql`insert into users (email, password_hash, is_anonymous) values (${email}, ${hash}, false) returning id, email, role, is_anonymous`;
    }
    await sql`insert into profiles (id, display_name, phone) values (${user.id}, ${name}, ${phone})
      on conflict (id) do update set display_name = excluded.display_name, phone = excluded.phone`;
    return issue(user, str(b.device));
  });

  app.post('/auth/login', async (req) => {
    const b = (req.body ?? {}) as { email?: string; password?: string; device?: string };
    // One box: email or mobile number
    const id = str(b.email).trim().toLowerCase();
    const phone = id.includes('@') ? null : normalizePhone(id);
    await rateLimit(ip(req), 'login', 900, 20);
    await rateLimit(`login:${phone ?? id}`, 'login', 3600, 10);
    const [user] = phone
      ? await sql`select u.id, u.email, u.role, u.is_anonymous, u.password_hash, u.disabled_at from users u join profiles p on p.id = u.id where p.phone = ${phone}`
      : await sql`select id, email, role, is_anonymous, password_hash, disabled_at from users where email = ${id}`;
    const ok = await verifyPassword(str(b.password), user?.password_hash ?? null);
    if (!user || !ok || user.disabled_at) throw new HttpError(401, 'bad_login', 'Email/mobile or password is wrong');
    await sql`update users set last_login_at = now() where id = ${user.id}`;
    return issue(user, str(b.device));
  });

  app.post('/auth/refresh', async (req) => {
    await rateLimit(ip(req), 'refresh', 600, 120);
    const token = str((req.body as { refreshToken?: string } | undefined)?.refreshToken);
    if (!token) throw new HttpError(401, 'unauthorized');
    const [s] = await sql`select s.id, s.user_id, s.device, s.revoked_at, s.expires_at, u.id as uid, u.email, u.role, u.is_anonymous, u.disabled_at
      from auth_sessions s join users u on u.id = s.user_id where s.token_hash = ${sha256(token)}`;
    if (!s) throw new HttpError(401, 'unauthorized');
    if (s.revoked_at) {
      // A used (rotated) token came back: someone may have copied it. Sign out every device of this user.
      await sql`update auth_sessions set revoked_at = now() where user_id = ${s.user_id} and revoked_at is null`;
      throw new HttpError(401, 'session_revoked');
    }
    if (new Date(s.expires_at) < new Date() || s.disabled_at) throw new HttpError(401, 'session_expired');
    return issue({ id: s.uid, email: s.email, role: s.role, is_anonymous: s.is_anonymous }, s.device ?? undefined, s.id);
  });

  app.post('/auth/logout', async (req) => {
    const token = str((req.body as { refreshToken?: string } | undefined)?.refreshToken);
    if (token) await sql`update auth_sessions set revoked_at = now() where token_hash = ${sha256(token)} and revoked_at is null`;
    return { ok: true };
  });

  app.post('/auth/change-password', async (req) => {
    const u = await requireUser(req);
    await rateLimit(u.id, 'change_pw', 3600, 10);
    const b = (req.body ?? {}) as { oldPassword?: string; newPassword?: string };
    const problem = passwordProblem(str(b.newPassword));
    if (problem) throw new HttpError(400, 'weak_password', problem);
    const [row] = await sql`select password_hash from users where id = ${u.id}`;
    if (!(await verifyPassword(str(b.oldPassword), row?.password_hash ?? null))) throw new HttpError(401, 'bad_login', 'Current password is wrong');
    await sql`update users set password_hash = ${await hashPassword(str(b.newPassword))} where id = ${u.id}`;
    await sql`update auth_sessions set revoked_at = now() where user_id = ${u.id} and revoked_at is null`;
    return { ok: true, signInAgain: true };
  });
}
