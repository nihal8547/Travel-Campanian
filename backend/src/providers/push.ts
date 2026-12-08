// Push notifications.
// Delivery: Expo Push service (free). On Android every push app must go through Google's FCM transport;
// Expo handles that with an FCM key uploaded once in the Expo dashboard. No Firebase SDK, login or database is used.
// Every notification is also saved to the in-app inbox (notifications_log), so it is never lost when push is off.
import { sql } from '../db.ts';
import { optEnv } from '../env.ts';

export interface Push { to: string; title: string; body: string; data?: Record<string, unknown>; channelId?: string }
export type PushKind = 'weekend_drop' | 'fare_alert' | 'trip_leave' | 'trip_checkin' | 'event';

export async function sendPush(messages: Push[]) {
  if (!messages.length) return;
  for (let i = 0; i < messages.length; i += 100) {
    const chunk = messages.slice(i, i + 100).map((m) => ({ sound: 'default', priority: 'high', ...m }));
    const headers: Record<string, string> = { 'Content-Type': 'application/json', Accept: 'application/json' };
    const tok = optEnv('EXPO_ACCESS_TOKEN');
    if (tok) headers.Authorization = `Bearer ${tok}`;
    try {
      const res = await fetch('https://exp.host/--/api/v2/push/send', { method: 'POST', headers, body: JSON.stringify(chunk) });
      if (!res.ok) { console.error(JSON.stringify({ push: res.status })); continue; }
      const out = (await res.json()) as { data?: { status: string; details?: { error?: string } }[] };
      // Remove tokens of uninstalled apps
      const dead = (out.data ?? []).map((d, j) => (d.details?.error === 'DeviceNotRegistered' ? chunk[j].to : null)).filter((x): x is string => !!x);
      if (dead.length) await sql`delete from push_tokens where token in ${sql(dead)}`;
    } catch (e) {
      console.error(JSON.stringify({ push: 'network', error: String(e) }));
    }
  }
}

/** Save to the user's inbox, then push to their devices. Marketing kinds respect a weekly cap. */
export async function pushUser(userId: string, kind: PushKind, msg: Omit<Push, 'to'>, refId?: string, weeklyCap?: number) {
  if (weeklyCap) {
    const [{ n }] = await sql`select count(*)::int as n from notifications_log
      where user_id = ${userId} and kind in ('weekend_drop','event') and sent_at > now() - interval '7 days'`;
    if (n >= weeklyCap) return false;
  }
  await sql`insert into notifications_log (user_id, kind, ref_id, title, body, data)
    values (${userId}, ${kind}, ${refId ?? null}, ${msg.title}, ${msg.body}, ${sql.json((msg.data ?? {}) as never)})`;
  const tokens = await sql`select token from push_tokens where user_id = ${userId}`;
  if (!tokens.length) return true; // still delivered to the in-app inbox
  const channelId = kind.startsWith('trip') ? 'trip' : kind === 'fare_alert' ? 'alerts' : 'offers';
  await sendPush(tokens.map((t) => ({ to: t.token as string, channelId, ...msg })));
  return true;
}
