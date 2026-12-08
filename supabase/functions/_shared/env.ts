// All secrets come from Supabase function secrets (supabase secrets set ...). Never from the app.
export function env(name: string, fallback?: string): string {
  const v = Deno.env.get(name) ?? fallback;
  if (v === undefined || v === '') throw new Error(`Missing secret ${name}`);
  return v;
}
export const optEnv = (name: string) => Deno.env.get(name) || undefined;

export const CONFIG = {
  geminiModel: () => env('GEMINI_MODEL', 'gemini-3.5-flash'),
  geminiImageModel: () => env('GEMINI_IMAGE_MODEL', 'gemini-3.1-flash-image'),
  /** Monthly guard so free tiers are not exceeded by accident; edit via secrets */
  maxChatPerUserPerHour: () => Number(env('MAX_CHAT_PER_HOUR', '40')),
};
