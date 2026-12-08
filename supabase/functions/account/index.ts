// POST {action:'export'} -> all personal data (Qatar PDPPL right of access)
// POST {action:'delete'} -> deletes the account and all personal data (Google Play account deletion requirement)
import { admin, HttpError, json, readJson, requireUser, serve } from '../_shared/http.ts';

serve(async (req) => {
  const user = await requireUser(req);
  const { action } = await readJson<{ action: string }>(req);
  const db = admin();
  if (action === 'export') {
    const [profile, plans, chats, alerts, reports] = await Promise.all([
      db.from('profiles').select('*').eq('id', user.id).single(),
      db.from('plans').select('*, plan_stops(*)').eq('user_id', user.id),
      db.from('chat_messages').select('role,text,created_at').eq('user_id', user.id).order('created_at'),
      db.from('fare_alerts').select('*').eq('user_id', user.id),
      db.from('content_reports').select('*').eq('user_id', user.id),
    ]);
    return json({ exportedAt: new Date().toISOString(), email: user.email ?? null, profile: profile.data, plans: plans.data, chat: chats.data, fareAlerts: alerts.data, reports: reports.data });
  }
  if (action === 'delete') {
    // every user table references auth.users with ON DELETE CASCADE; reports are anonymised (SET NULL)
    const { error } = await db.auth.admin.deleteUser(user.id);
    if (error) throw error;
    return json({ deleted: true });
  }
  throw new HttpError(400, 'bad_action');
});
