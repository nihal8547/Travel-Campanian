// Admin panel API. Every route re-checks the admin role in the database.
import type { FastifyInstance } from 'fastify';
import { sql } from '../db.ts';
import { HttpError, isUuid, num, requireAdmin, str } from '../http.ts';
import { discover, generateMedia, placesSync, uploadMedia } from '../jobs/content.ts';
import { fareAlerts, weekendDrop } from '../jobs/notify.ts';

const pick = (b: Record<string, unknown>, keys: readonly string[]) => Object.fromEntries(Object.entries(b).filter(([k]) => keys.includes(k)));
const PLACE_EDIT = ['name_en', 'name_ar', 'category', 'indoor', 'shaded', 'family_friendly', 'wheelchair', 'avg_cost_qar', 'typical_visit_min', 'tags', 'description_en', 'description_ar', 'status', 'cuisine'] as const;
const EVENT_EDIT = ['title_en', 'title_ar', 'description_en', 'category', 'venue_name', 'starts_at', 'ends_at', 'gates_open_at', 'is_free', 'price_min_qar', 'price_max_qar', 'ticket_url', 'nearest_metro', 'parking_note', 'source_name', 'source_url', 'status'] as const;
const OFFER_EDIT = ['title', 'description', 'merchant_name', 'category', 'discount_text', 'min_price_qar', 'starts_at', 'ends_at', 'url', 'source_type', 'source_url', 'status'] as const;

function dbErr(e: unknown): never {
  const code = String((e as { code?: string }).code ?? '');
  if (code.startsWith('23') || code.startsWith('22')) throw new HttpError(400, 'bad_value', (e as Error).message);
  throw e;
}

export async function adminRoutes(app: FastifyInstance) {
  app.addHook('preHandler', async (req) => { await requireAdmin(req); });

  app.get('/admin/stats', async () => {
    const [r] = await sql`select
      (select count(*)::int from places where status = 'active') as places,
      (select count(*)::int from events where status = 'draft') as "draftEvents",
      (select count(*)::int from events where status = 'published' and starts_at >= now()) as "liveEvents",
      (select count(*)::int from offers where status = 'draft') as "draftOffers",
      (select count(*)::int from offers where status = 'published' and ends_at > now()) as "liveOffers",
      (select count(*)::int from content_reports where status = 'open') as reports,
      (select count(*)::int from users) as users,
      (select count(*)::int from users where not is_anonymous) as "registeredUsers",
      (select count(*)::int from users where created_at > now() - interval '24 hours') as "newUsers24h",
      (select count(distinct user_id)::int from auth_sessions where last_used_at > now() - interval '24 hours') as "activeUsers24h",
      (select count(distinct user_id)::int from auth_sessions where last_used_at > now() - interval '7 days') as "activeUsers7d",
      (select count(*)::int from chat_messages where role = 'user' and created_at > now() - interval '24 hours') as "chats24h",
      (select count(*)::int from plans) as plans,
      (select count(*)::int from push_tokens) as "pushDevices"`;
    return r;
  });

  // Users: who signed up, how to reach them, how active they are
  app.get('/admin/users', async (req) => {
    const q = (req.query ?? {}) as { q?: string; filter?: string; page?: string };
    const page = Math.max(0, Number(q.page) || 0);
    const like = q.q ? `%${String(q.q).trim().replace(/[%_\\]/g, '')}%` : null;
    const filter = q.filter === 'registered' ? 'registered' : q.filter === 'guests' ? 'guests' : q.filter === 'admins' ? 'admins' : 'all';
    const rows = await sql`select u.id, u.email, u.role, u.is_anonymous, u.created_at, u.last_login_at, u.disabled_at,
        p.display_name, p.phone, p.locale, p.user_type, a.name_en as area,
        (select max(last_used_at) from auth_sessions s where s.user_id = u.id) as last_active_at,
        (select device from auth_sessions s where s.user_id = u.id order by last_used_at desc limit 1) as device,
        (select count(*)::int from chat_messages m where m.user_id = u.id and m.role = 'user') as questions,
        (select count(*)::int from plans pl where pl.user_id = u.id) as plans,
        exists (select 1 from push_tokens t where t.user_id = u.id) as push
      from users u left join profiles p on p.id = u.id left join areas a on a.id = p.home_area_id
      where (${filter} = 'all' or (${filter} = 'registered' and not u.is_anonymous) or (${filter} = 'guests' and u.is_anonymous) or (${filter} = 'admins' and u.role = 'admin'))
        and (${like}::text is null or u.email ilike ${like} or p.display_name ilike ${like} or p.phone ilike ${like})
      order by coalesce((select max(last_used_at) from auth_sessions s where s.user_id = u.id), u.created_at) desc
      limit 50 offset ${page * 50}`;
    const [c] = await sql`select count(*)::int as n from users u left join profiles p on p.id = u.id
      where (${filter} = 'all' or (${filter} = 'registered' and not u.is_anonymous) or (${filter} = 'guests' and u.is_anonymous) or (${filter} = 'admins' and u.role = 'admin'))
        and (${like}::text is null or u.email ilike ${like} or p.display_name ilike ${like} or p.phone ilike ${like})`;
    return { total: c.n, page, rows };
  });

  app.get('/admin/users/:id', async (req) => {
    const id = (req.params as { id: string }).id;
    if (!isUuid(id)) throw new HttpError(404, 'not_found');
    const [user] = await sql`select u.id, u.email, u.role, u.is_anonymous, u.created_at, u.last_login_at, u.disabled_at, p.*
      from users u left join profiles p on p.id = u.id where u.id = ${id}`;
    if (!user) throw new HttpError(404, 'not_found');
    const sessions = await sql`select device, created_at, last_used_at, expires_at, revoked_at from auth_sessions where user_id = ${id} order by last_used_at desc limit 10`;
    const plans = await sql`select id, title, status, plan_date, created_at from plans where user_id = ${id} order by created_at desc limit 20`;
    const questions = await sql`select text, created_at from chat_messages where user_id = ${id} and role = 'user' order by created_at desc limit 20`;
    return { user, sessions, plans, questions };
  });

  // Block / unblock (signs the user out everywhere when blocking). Admins cannot block themselves.
  app.patch('/admin/users/:id', async (req) => {
    const me = await requireAdmin(req);
    const id = (req.params as { id: string }).id;
    const b = (req.body ?? {}) as { disabled?: boolean };
    if (!isUuid(id) || id === me.id) throw new HttpError(400, 'bad_request');
    if (b.disabled === true) {
      await sql`update users set disabled_at = now() where id = ${id}`;
      await sql`update auth_sessions set revoked_at = now() where user_id = ${id} and revoked_at is null`;
    } else if (b.disabled === false) await sql`update users set disabled_at = null where id = ${id}`;
    return { ok: true };
  });

  app.get('/admin/places', async () => sql`select id, google_place_id, name_en, category, indoor, shaded, family_friendly, avg_cost_qar, tags, status, location_refreshed_at
    from places order by created_at desc limit 300`);
  app.patch('/admin/places/:id', async (req) => {
    const id = (req.params as { id: string }).id;
    const p = pick((req.body ?? {}) as Record<string, unknown>, PLACE_EDIT);
    if (!isUuid(id) || !Object.keys(p).length) throw new HttpError(400, 'bad_request');
    await sql`update places set ${sql(p as never, Object.keys(p) as never)} where id = ${id}`.catch(dbErr);
    return { ok: true };
  });
  app.post('/admin/places-sync', async (req) => {
    const b = (req.body ?? {}) as { mode?: string; query?: string; category?: string };
    if (!['import', 'seed', 'refresh'].includes(str(b.mode))) throw new HttpError(400, 'bad_mode');
    return placesSync(b.mode as 'import', b.query, b.category);
  });

  for (const kind of ['events', 'offers'] as const) {
    const cols = kind === 'events' ? EVENT_EDIT : OFFER_EDIT;
    app.get(`/admin/${kind}`, async (req) => {
      const status = str((req.query as { status?: string }).status);
      const where = status && status !== 'all' ? sql`where status = ${status}` : sql``;
      return kind === 'events'
        ? sql`select e.*, st_y(e.location::geometry) as lat, st_x(e.location::geometry) as lng from events e ${where} order by starts_at limit 300`
        : sql`select * from offers ${where} order by ends_at limit 300`;
    });
    app.post(`/admin/${kind}`, async (req) => {
      const admin = await requireAdmin(req);
      const b = (req.body ?? {}) as Record<string, unknown>;
      const row: Record<string, unknown> = pick(b, cols);
      row.status = 'draft';
      row.discovered_by = 'admin';
      if (kind === 'events') {
        let lat = num(b.lat), lng = num(b.lng);
        if ((lat === undefined || lng === undefined) && b.venue_place_id) {
          const [v] = await sql`select st_y(location::geometry) as lat, st_x(location::geometry) as lng from places where google_place_id = ${str(b.venue_place_id)}`;
          lat = v?.lat; lng = v?.lng;
        }
        if (lat === undefined || lng === undefined) throw new HttpError(400, 'need_venue', 'Give the venue Google place ID (import it in Places first) or lat/lng');
        if (!row.source_name) row.source_name = 'Admin';
        if (!row.source_url) throw new HttpError(400, 'need_source', 'Source URL is required');
        row.location = `SRID=4326;POINT(${lng} ${lat})`;
        const [r] = await sql`insert into events ${sql(row as never, Object.keys(row) as never)} returning id`.catch(dbErr);
        return { id: r.id };
      }
      row.created_by = admin.id;
      if (!row.source_type) row.source_type = 'verified';
      const [r] = await sql`insert into offers ${sql(row as never, Object.keys(row) as never)} returning id`.catch(dbErr);
      return { id: r.id };
    });
    app.patch(`/admin/${kind}/:id`, async (req) => {
      const admin = await requireAdmin(req);
      const id = (req.params as { id: string }).id;
      const p: Record<string, unknown> = pick((req.body ?? {}) as Record<string, unknown>, cols);
      if (!isUuid(id) || !Object.keys(p).length) throw new HttpError(400, 'bad_request');
      if (p.status === 'published') {
        p.verified_at = new Date().toISOString();
        if (kind === 'events') p.verified_by = admin.id; else p.source_type = 'verified';
      }
      await sql`update ${sql(kind)} set ${sql(p as never, Object.keys(p) as never)} where id = ${id}`.catch(dbErr);
      return { ok: true };
    });
    app.delete(`/admin/${kind}/:id`, async (req) => {
      const id = (req.params as { id: string }).id;
      if (!isUuid(id)) throw new HttpError(400, 'bad_request');
      await sql`delete from ${sql(kind)} where id = ${id} and status = 'draft'`;
      return { ok: true };
    });
  }

  app.get('/admin/reports', async () => sql`select * from content_reports where status = 'open' order by created_at desc limit 100`);
  app.patch('/admin/reports/:id', async (req) => {
    const id = (req.params as { id: string }).id;
    const status = str((req.body as { status?: string } | undefined)?.status);
    if (!isUuid(id) || !['reviewed', 'actioned', 'dismissed'].includes(status)) throw new HttpError(400, 'bad_request');
    await sql`update content_reports set status = ${status} where id = ${id}`;
    return { ok: true };
  });

  app.post('/admin/media', async (req) => {
    const b = (req.body ?? {}) as { targetType?: string; targetId?: string; prompt?: string };
    return generateMedia(str(b.targetType), str(b.targetId), b.prompt ? str(b.prompt) : undefined);
  });
  app.post('/admin/media/upload', { bodyLimit: 8 * 1024 * 1024 }, async (req) => {
    const b = (req.body ?? {}) as { targetType?: string; targetId?: string; base64?: string; mimeType?: string };
    return uploadMedia(str(b.targetType), str(b.targetId), str(b.base64), str(b.mimeType));
  });
  app.post('/admin/discover', async () => discover());
  app.post('/admin/run/:job', async (req) => {
    const job = (req.params as { job: string }).job;
    if (job === 'weekend-drop') return weekendDrop();
    if (job === 'fare-alerts') return fareAlerts();
    throw new HttpError(404, 'unknown_job');
  });
}
