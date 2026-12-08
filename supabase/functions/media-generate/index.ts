// Admin: POST {targetType, targetId, prompt?} -> AI illustration with Gemini image ("Nano Banana"), stored in Storage 'media'.
// Used for categories, events and offers without a real photo. Labelled "AI illustration" in the app (Play AI content policy).
import { admin, HttpError, json, readJson, requireAdmin, serve } from '../_shared/http.ts';
import { generateImage } from '../_shared/providers/gemini.ts';

const STYLE = 'Clean minimal flat illustration, soft off-white background, deep maroon (#7A1131) and warm gold (#E9C987) accents, subtle Qatari geometric star pattern, no text, no logos, no real people faces, square.';

serve(async (req) => {
  const user = await requireAdmin(req);
  const { targetType, targetId, prompt } = await readJson<{ targetType: string; targetId: string; prompt?: string }>(req);
  if (!['category', 'event', 'offer', 'area', 'place'].includes(targetType) || !targetId) throw new HttpError(400, 'bad_target');
  const subject = (prompt ?? `${targetType} ${targetId} in Qatar`).slice(0, 400);
  const img = await generateImage(`${subject}. ${STYLE}`);
  if (!img) throw new HttpError(502, 'no_image');
  const path = `${targetType}/${targetId}-${Date.now()}.png`;
  const bytes = Uint8Array.from(atob(img.data), (c) => c.charCodeAt(0));
  const db = admin();
  const { error } = await db.storage.from('media').upload(path, bytes, { contentType: img.mimeType, upsert: true });
  if (error) throw error;
  await db.from('media').upsert({ target_type: targetType, target_id: targetId, storage_path: path, is_ai_generated: true, prompt: subject }, { onConflict: 'target_type,target_id' });
  const { data } = db.storage.from('media').getPublicUrl(path);
  console.log(JSON.stringify({ media: path, by: user.id }));
  return json({ url: data.publicUrl, path });
});
