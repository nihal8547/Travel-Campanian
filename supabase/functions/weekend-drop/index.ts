// Cron Thursday 17:00 Doha. Opt-in only, max 2 offer/event pushes per user per week (pushUser cap).
import { admin, json, requireCron, serve } from '../_shared/http.ts';
import { pushUser } from '../_shared/providers/push.ts';

serve(async (req) => {
  requireCron(req);
  const db = admin();
  const weekendEnd = new Date(Date.now() + 3 * 864e5).toISOString();
  const [{ data: offers }, { data: events }] = await Promise.all([
    db.from('offers').select('id,title,merchant_name,category,discount_text').eq('status', 'published').gt('ends_at', new Date().toISOString()).lt('starts_at', weekendEnd).limit(50),
    db.from('events').select('id,title_en,category,starts_at,is_free').eq('status', 'published').gt('starts_at', new Date().toISOString()).lt('starts_at', weekendEnd).limit(50),
  ]);
  if (!offers?.length && !events?.length) return json({ sent: 0, reason: 'nothing_this_weekend' });
  const { data: users } = await db.from('profiles').select('id,interests,has_kids').eq('weekend_drop', true).limit(10000);
  let sent = 0;
  for (const u of users ?? []) {
    const interests = new Set<string>(u.interests ?? []);
    const pickOffers = (offers ?? []).filter((o) => interests.has(o.category) || (u.has_kids && o.category === 'family')).concat(offers ?? []).slice(0, 3);
    const pickEvents = (events ?? []).filter((e) => interests.has(e.category) || (u.has_kids && e.category === 'family')).concat(events ?? []).slice(0, 2);
    const names = [...pickEvents.map((e) => e.title_en), ...pickOffers.map((o) => o.merchant_name)].filter((v, i, a) => a.indexOf(v) === i).slice(0, 3);
    if (!names.length) continue;
    const ok = await pushUser(u.id, 'weekend_drop', { title: '🎉 Your Weekend Drop is here', body: `${names.join(' · ')} and more picks for you this weekend.`, data: { url: '/explore' } }, new Date().toISOString().slice(0, 10), 2);
    if (ok) sent++;
  }
  return json({ users: users?.length ?? 0, sent });
});
