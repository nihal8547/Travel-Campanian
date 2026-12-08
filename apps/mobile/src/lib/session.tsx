import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { ensureSession, supabase } from './supabase';
import { initLocale, setLocale, type Locale } from './i18n';

export interface Profile {
  id: string; locale: Locale; user_type: 'resident' | 'tourist'; interests: string[]; budget_level: number; has_kids: boolean; transport_pref: string;
  ai_consent_at: string | null; location_consent_at: string | null; weekend_drop: boolean; fare_alerts_push: boolean; home_area_id: number | null;
}
interface Ctx { ready: boolean; error?: string; profile: Profile | null; update: (p: Partial<Profile>) => Promise<void>; reload: () => Promise<void>; onboarded: boolean; setOnboarded: () => Promise<void> }
const SessionCtx = createContext<Ctx>(null as unknown as Ctx);

export function SessionProvider({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string>();
  const [profile, setProfile] = useState<Profile | null>(null);
  const [onboarded, setOnb] = useState(false);

  const reload = useCallback(async () => {
    const s = await ensureSession();
    if (!s) return;
    const { data } = await supabase.from('profiles').select('*').eq('id', s.user.id).single();
    if (data) { setProfile(data as Profile); setLocale((data as Profile).locale); }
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

  const update = useCallback(async (p: Partial<Profile>) => {
    if (!profile) return;
    const next = { ...profile, ...p };
    setProfile(next);
    if (p.locale) { setLocale(p.locale); await AsyncStorage.setItem('locale', p.locale); }
    const { error: e } = await supabase.from('profiles').update(p).eq('id', profile.id);
    if (e) { setProfile(profile); throw e; }
  }, [profile]);

  const setOnboarded = useCallback(async () => { await AsyncStorage.setItem('onboarded', '1'); setOnb(true); }, []);
  return <SessionCtx.Provider value={{ ready, error, profile, update, reload, onboarded, setOnboarded }}>{children}</SessionCtx.Provider>;
}
export const useSession = () => useContext(SessionCtx);
