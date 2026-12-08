import Constants from 'expo-constants';

const extra = (Constants.expoConfig?.extra ?? {}) as Record<string, string | undefined>;
/** Your own Wayla API on your VPS, e.g. https://api.yourdomain.com (HTTPS only in release builds). */
export const API_URL = (process.env.EXPO_PUBLIC_API_URL ?? extra.apiUrl ?? '').replace(/\/$/, '');
export const APP_VERSION = Constants.expoConfig?.version ?? '1.1.0';
export const PRIVACY_URL = process.env.EXPO_PUBLIC_PRIVACY_URL ?? 'https://nihal8547.github.io/Travel-Campanian/privacy';
export const DELETE_URL = process.env.EXPO_PUBLIC_DELETE_URL ?? 'https://nihal8547.github.io/Travel-Campanian/delete-account';
