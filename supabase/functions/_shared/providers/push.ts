// Expo push service (free). Tokens are registered by the app into push_tokens.
import { admin } from '../http.ts';
import { optEnv } from '../env.ts';

export interface Push { to: string; title: string; body: string; data?: Record<string, unknown>; channelId?: string }

export async function sendPush(messages: Push[]) {
  if (!messages.length) return;
  for (let i = 0; i < messages.length; i += 100) {
    const chunk = messages.slice(i, i + 100).map((m) => ({ sound: 'default', priority: 'high', ...m }));
    const headers: Record<string, string> = { 'Content-Type': 'application/json', Accept: 'application/json' };
    const tok = optEnv('EXPO_ACCESS_TOKEN');
    if (tok) headers.Authorization = `Bearer ${tok}`;
    const res = await fetch('https://exp.host/--/api/v2/push/send', { method: 'POST', headers, body: JSON.stringify(chunk) });
    if (!res.ok) console.error(JSON.stringify({ push: res.status }));
  }
}

/** Send to all devices of a user, log it, respect weekly caps for marketing-type pushes */
export async function pushUser(userId: string, kind: 'weekend_drop' | 'fare_alert' | 'trip_leave' | 'trip_checkin' | 'event', msg: Omit<Push, 'to'>, refId?: string, weeklyCap?: number) {
  const db = admin();
  if (weeklyCap) {
    const since = new Date(Date.now() - 7 * 864e5).toISOString();
    const { count } = await db.from('notifications_log').select('id', { count: 'exact', head: true }).eq('user_id', userId).in('kind', ['weekend_drop', 'event']).gte('sent_at', since);
    if ((count ?? 0) >= weeklyCap) return false;
  }
  const { data: tokens } = await db.from('push_tokens').select('token').eq('user_id', userId);
  if (!tokens?.length) return false;
  const channelId = kind.startsWith('trip') ? 'trip' : kind === 'fare_alert' ? 'alerts' : 'offers';
  await sendPush(tokens.map((t) => ({ to: t.token, channelId, ...msg })));
  await db.from('notifications_log').insert({ user_id: userId, kind, ref_id: refId });
  return true;
}
