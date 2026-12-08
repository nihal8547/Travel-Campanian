import Constants from 'expo-constants';

const extra = (Constants.expoConfig?.extra ?? {}) as Record<string, string | undefined>;
export const SUPABASE_URL = process.env.EXPO_PUBLIC_SUPABASE_URL ?? extra.supabaseUrl ?? '';
/** Public anon key: safe to ship; every table is protected by row level security. */
export const SUPABASE_ANON_KEY = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY ?? extra.supabaseAnonKey ?? '';
export const APP_VERSION = Constants.expoConfig?.version ?? '1.0.0';
export const PRIVACY_URL = process.env.EXPO_PUBLIC_PRIVACY_URL ?? 'https://nihal8547.github.io/Travel-Campanian/privacy';
export const DELETE_URL = process.env.EXPO_PUBLIC_DELETE_URL ?? 'https://nihal8547.github.io/Travel-Campanian/delete-account';
