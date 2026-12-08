// Profile, consents, push tokens, inbox, reports, account export/delete (Qatar PDPPL + Google Play account deletion).
import type { FastifyInstance } from 'fastify';
import { sql } from '../db.ts';
import { discover } from '../jobs/content.ts';
import { normalizePhone } from '../auth/phone.ts';
import { HttpError, isUuid, rateLimit, requireUser, str } from '../http.ts';

const PROFILE_COLS = ['display_name', 'locale', 'user_type', 'home_area_id', 'interests', 'budget_level', 'has_kids', 'diet', 'transport_pref', 'weekend_drop', 'fare_alerts_push'] as const;

async function profileOf(id: string) {
  const [p] = await sql`select p.*, u.email, u.is_anonymous, a.name_en as home_area_name from profiles p join users u on u.id = p.id left join areas a on a.id = p.home_area_id where p.id = ${id}`;
  if (!p) throw new HttpError(404, 'no_profile');
  return p;
}

/** Auto-discover runs at most every 12 h (shared with the worker); the first Explore visit after that wakes it up. */
export function kickDiscover(log: { error: (o: object, m?: string) => void }) {
  if (!process.env.TAVILY_API_KEY && !process.env.GEMINI_API_KEY) return;
  sql`insert into api_cache (key, value, expires_at) values ('discover:last-run', '{}'::jsonb, now() + interval '12 hours')
      on conflict (key) do update set value = excluded.value, expires_at = excluded.expires_at where api_cache.expires_at < now() returning key`
    .then((r) => { if (r.length) discover().catch((e) => log.error({ error: String(e).slice(0, 300) }, 'discover_failed')); })
    .catch(() => {});
}

export async function meRoutes(app: FastifyInstance) {
  app.get('/me', async (req) => profileOf((await requireUser(req)).id));

  app.patch('/me', async (req) => {
    const u = await requireUser(req);
    const b = (req.body ?? {}) as Record<string, unknown>;
    const patch: Record<string, unknown> = {};
    for (const k of PROFILE_COLS) if (k in b) patch[k] = b[k];
    if ('display_name' in b) { const n = str(b.display_name).trim().replace(/\s+/g, ' '); if (n.length < 2 || n.length > 60) throw new HttpError(400, 'bad_name', 'Please enter your name'); patch.display_name = n; }
    if ('phone' in b) {
      const ph = b.phone ? normalizePhone(str(b.phone)) : null;
      if (b.phone && !ph) throw new HttpError(400, 'bad_phone', 'Please enter a valid mobile number');
      if (ph) { const [t] = await sql`select 1 from profiles where phone = ${ph} and id <> ${u.id}`; if (t) throw new HttpError(409, 'phone_taken', 'This mobile number is used by another account'); }
      patch.phone = ph;
    }
    // Consents are stamped by the server clock; sending null withdraws consent.
    for (const k of ['ai_consent_at', 'location_consent_at'] as const) if (k in b) patch[k] = b[k] ? new Date().toISOString() : null;
    if (Object.keys(patch).length) {
      try { await sql`update profiles set ${sql(patch as never, Object.keys(patch) as never)} where id = ${u.id}`; } catch (e) {
        if (String((e as { code?: string }).code).startsWith('23')) throw new HttpError(400, 'bad_value'); // check constraint
        throw e;
      }
    }
    return profileOf(u.id);
  });

  app.post('/me/push-token', async (req) => {
    const u = await requireUser(req);
    const b = (req.body ?? {}) as { token?: string; platform?: string };
    const token = str(b.token);
    if (!/^(ExponentPushToken|ExpoPushToken)\[[^\]]{10,200}\]$/.test(token)) throw new HttpError(400, 'bad_token');
    const platform = b.platform === 'ios' ? 'ios' : 'android';
    await sql`insert into push_tokens (user_id, token, platform) values (${u.id}, ${token}, ${platform})
      on conflict (user_id, token) do update set updated_at = now()`;
    return { ok: true };
  });

  app.delete('/me/push-token', async (req) => {
    const u = await requireUser(req);
    const token = str((req.body as { token?: string } | undefined)?.token);
    await sql`delete from push_tokens where user_id = ${u.id} ${token ? sql`and token = ${token}` : sql``}`;
    return { ok: true };
  });

  app.get('/me/notifications', async (req) => {
    const u = await requireUser(req);
    const items = await sql`select id, kind, title, body, data, read_at, sent_at from notifications_log
      where user_id = ${u.id} and title is not null order by sent_at desc limit 50`;
    return { items, unread: items.filter((i) => !i.read_at).length };
  });

  app.post('/me/notifications/read', async (req) => {
    const u = await requireUser(req);
    await sql`update notifications_log set read_at = now() where user_id = ${u.id} and read_at is null`;
    return { ok: true };
  });

  // Report button on AI replies, places, events, offers (Play AI-generated content policy)
  app.post('/reports', async (req) => {
    const u = await requireUser(req);
    await rateLimit(u.id, 'report', 3600, 30);
    const b = (req.body ?? {}) as { targetType?: string; targetId?: string; reason?: string; details?: string };
    if (!['ai_reply', 'place', 'event', 'offer'].includes(str(b.targetType)) || !str(b.targetId)) throw new HttpError(400, 'bad_target');
    const reason = ['wrong_info', 'offensive', 'unsafe', 'closed', 'other'].includes(str(b.reason)) ? str(b.reason) : 'other';
    await sql`insert into content_reports (user_id, target_type, target_id, reason, details)
      values (${u.id}, ${str(b.targetType)}, ${str(b.targetId).slice(0, 100)}, ${reason}, ${str(b.details).slice(0, 1000) || null})`;
    return { ok: true };
  });

  // Right of access (PDPPL): everything we hold about the user
  app.get('/me/export', async (req) => {
    const u = await requireUser(req);
    await rateLimit(u.id, 'export', 3600, 5);
    const [user] = await sql`select id, email, is_anonymous, created_at, last_login_at from users where id = ${u.id}`;
    const [profile, plans, chat, alerts, reports, notifications] = await Promise.all([
      profileOf(u.id),
      sql`select p.*, coalesce((select json_agg(s order by s.seq) from plan_stops s where s.plan_id = p.id), '[]') as stops from plans p where p.user_id = ${u.id}`,
      sql`select role, text, created_at from chat_messages where user_id = ${u.id} order by created_at`,
      sql`select * from fare_alerts where user_id = ${u.id}`,
      sql`select target_type, target_id, reason, details, created_at from content_reports where user_id = ${u.id}`,
      sql`select kind, title, body, sent_at from notifications_log where user_id = ${u.id}`,
    ]);
    return { exportedAt: new Date().toISOString(), account: user, profile, plans, chat, fareAlerts: alerts, reports, notifications };
  });

  // In-app account deletion (Google Play requirement). Every user table cascades; reports are kept anonymised.
  app.delete('/me', async (req) => {
    const u = await requireUser(req);
    await sql`delete from users where id = ${u.id}`;
    return { deleted: true };
  });

  // Public data used by the app
  app.get('/areas', async () => sql`select id::int as id, name_en, name_ar, st_y(location::geometry) as lat, st_x(location::geometry) as lng from areas order by name_en`);

  app.get('/events', async (req) => {
    await requireUser(req);
    const q = req.query as { from?: string; to?: string };
    const from = q.from && !Number.isNaN(Date.parse(q.from)) ? new Date(q.from).toISOString() : new Date().toISOString();
    const to = q.to && !Number.isNaN(Date.parse(q.to)) ? new Date(q.to).toISOString() : new Date(Date.now() + 14 * 864e5).toISOString();
    // Verified (admin-published) events plus auto-found ones from the web (labelled, with source link) unless an admin removed them
    const auto = process.env.AUTO_SHOW_DISCOVERED !== '0';
    kickDiscover(req.log);
    return sql`select id, title_en, title_ar, category, venue_name, starts_at, ends_at, is_free, price_min_qar, ticket_url, nearest_metro, source_name, source_url,
        st_y(location::geometry) as lat, st_x(location::geometry) as lng, (status = 'published') as verified,
        (select storage_path from media m where m.target_type = 'event' and m.target_id = e.id::text) as image_path
      from events e where (status = 'published' or (${auto} and status = 'draft' and discovered_by = 'ai_search'))
        and starts_at >= ${from} and starts_at <= ${to} order by starts_at limit 40`;
  });

  // History: the user's plans (newest first) with stop count and first stops
  app.get('/plans', async (req) => {
    const u = await requireUser(req);
    return sql`select p.id, p.title, p.status, p.plan_date, p.created_at,
        (select count(*)::int from plan_stops s where s.plan_id = p.id) as stop_count,
        (select coalesce(array_agg(name order by seq), '{}') from (select name, seq from plan_stops s where s.plan_id = p.id order by seq limit 3) x) as first_stops
      from plans p where p.user_id = ${u.id} and p.status <> 'cancelled' order by p.created_at desc limit 50`;
  });

  // History: past Wayla chats, titled by their first question
  app.get('/chats', async (req) => {
    const u = await requireUser(req);
    return sql`select s.id, s.created_at,
        (select text from chat_messages m where m.session_id = s.id and m.role = 'user' order by created_at limit 1) as title,
        (select max(created_at) from chat_messages m where m.session_id = s.id) as last_at,
        (select count(*)::int from chat_messages m where m.session_id = s.id) as message_count
      from chat_sessions s where s.user_id = ${u.id}
        and exists (select 1 from chat_messages m where m.session_id = s.id)
      order by last_at desc nulls last limit 50`;
  });

  app.get('/chats/:id', async (req) => {
    const u = await requireUser(req);
    const id = (req.params as { id: string }).id;
    if (!isUuid(id)) throw new HttpError(404, 'chat_not_found');
    const [s] = await sql`select id from chat_sessions where id = ${id} and user_id = ${u.id}`;
    if (!s) throw new HttpError(404, 'chat_not_found');
    const messages = await sql`select id, role, text, payload, created_at from chat_messages where session_id = ${id} order by created_at limit 200`;
    return { id, messages };
  });

  app.get('/plans/:id', async (req) => {
    const u = await requireUser(req);
    const id = (req.params as { id: string }).id;
    if (!isUuid(id)) throw new HttpError(404, 'plan_not_found');
    const [plan] = await sql`select id, title, status, plan_date, verify_rounds, party_size, budget_qar_pp, transport from plans where id = ${id} and user_id = ${u.id}`;
    if (!plan) throw new HttpError(404, 'plan_not_found');
    const stops = await sql`select seq, name, lat, lng, planned_start, planned_end, leave_by, status, checks, travel_min_from_prev from plan_stops where plan_id = ${id} order by seq`;
    return { ...plan, stops };
  });
}
