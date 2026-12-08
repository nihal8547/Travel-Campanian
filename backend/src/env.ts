// All secrets come from environment variables on the VPS (backend/.env, never committed, never in the app).
export function env(name: string, fallback?: string): string {
  const v = process.env[name] || fallback;
  if (v === undefined || v === '') throw new Error(`Missing secret ${name}`);
  return v;
}
export const optEnv = (name: string) => process.env[name] || undefined;

export const CONFIG = {
  geminiModel: () => env('GEMINI_MODEL', 'gemini-3.5-flash'),
  geminiImageModel: () => env('GEMINI_IMAGE_MODEL', 'gemini-3.1-flash-image'),
  /** Per-user guard so free tiers are not exceeded by accident */
  maxChatPerUserPerHour: () => Number(env('MAX_CHAT_PER_HOUR', '40')),
  guestFreeChats: () => Number(env('GUEST_FREE_CHATS', '2')),
  mediaDir: () => env('MEDIA_DIR', './data/media'),
  /** Public base URL of this API, e.g. https://api.example.com (used for media links) */
  publicUrl: () => env('PUBLIC_URL', 'http://localhost:8080').replace(/\/$/, ''),
};
