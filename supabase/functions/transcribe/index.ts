// POST { audioBase64, mimeType, locale } -> { text }   (mic button; audio is not stored)
import { HttpError, json, rateLimit, readJson, requireUser, serve, admin } from '../_shared/http.ts';
import { transcribe } from '../_shared/providers/gemini.ts';

serve(async (req) => {
  const user = await requireUser(req);
  const { audioBase64, mimeType, locale } = await readJson<{ audioBase64: string; mimeType: string; locale?: string }>(req);
  if (!audioBase64 || audioBase64.length > 4_000_000) throw new HttpError(400, 'audio_too_large');
  if (!/^audio\//.test(mimeType ?? '')) throw new HttpError(400, 'bad_mime');
  const { data: p } = await admin().from('profiles').select('ai_consent_at').eq('id', user.id).single();
  if (!p?.ai_consent_at) throw new HttpError(403, 'ai_consent_required');
  await rateLimit(user.id, 'voice', 3600, 60);
  return json({ text: await transcribe(audioBase64, mimeType, locale ?? 'en') });
});
