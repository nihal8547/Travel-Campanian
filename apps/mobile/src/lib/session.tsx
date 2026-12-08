import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { call } from './api';
import { getToken, onAuthChange } from './auth';
import { initLocale, setLocale, type Locale } from './i18n';

export interface Profile {
  id: string; locale: Locale; user_type: 'resident' | 'tourist'; interests: string[]; budget_level: number; has_kids: boolean; transport_pref: string;
  ai_consent_at: string | null; location_consent_at: string | null; weekend_drop: boolean; fare_alerts_push: boolean; home_area_id: number | null;
  email: string | null; is_anonymous: boolean; home_area_name?: string | null; display_name?: string | null; phone?: string | null;
}
interface Ctx { ready: boolean; error?: string; profile: Profile | null; update: (p: Partial<Profile>) => Promise<void>; reload: () => Promise<void>; onboarded: boolean; setOnboarded: () => Promise<void> }
const SessionCtx = createContext<Ctx>(null as unknown as Ctx);

export function SessionProvider({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string>();
  const [profile, setProfile] = useState<Profile | null>(null);
  const [onboarded, setOnb] = useState(false);

  const reload = useCallback(async () => {
    await getToken();
    const data = await call<Profile>('/me');
    setProfile(data);
    setLocale(data.locale);
  }, []);

  useEffect(() => {
    (async () => {
      try {
        initLocale(await AsyncStorage.getItem('locale'));
        setOnb((await AsyncStorage.getItem('onboarded')) === '1');
        await reload();
      } catch (e) { setError(String(e)); } finally { setReady(true); }
    })();
  }, [reload]);
  // sign in / sign out / account switch: load that account's profile
  useEffect(() => onAuthChange(() => { reload().catch(() => setProfile(null)); }), [reload]);

  const update = useCallback(async (p: Partial<Profile>) => {
    if (!profile) return;
    const next = { ...profile, ...p };
    setProfile(next);
    if (p.locale) { setLocale(p.locale); await AsyncStorage.setItem('locale', p.locale); }
    try { setProfile(await call<Profile>('/me', { method: 'PATCH', body: p })); } catch (e) { setProfile(profile); throw e; }
  }, [profile]);

  const setOnboarded = useCallback(async () => { await AsyncStorage.setItem('onboarded', '1'); setOnb(true); }, []);
  return <SessionCtx.Provider value={{ ready, error, profile, update, reload, onboarded, setOnboarded }}>{children}</SessionCtx.Provider>;
}
export const useSession = () => useContext(SessionCtx);
