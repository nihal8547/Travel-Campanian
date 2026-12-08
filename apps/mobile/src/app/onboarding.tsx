import React, { useState } from 'react';
import { Text, View } from 'react-native';
import { router } from 'expo-router';
import { useSession } from '@/lib/session';
import { setLocale, t, type Locale } from '@/lib/i18n';
import { C, F } from '@/lib/theme';
import { Btn, H, P, Pill, Screen, s } from '@/components/ui';
import { Mascot } from '@/components/Mascot';

const INTERESTS = [
  ['beach', 'sun'], ['food', 'bowl'], ['museum', 'star'], ['park', 'pin'], ['mall', 'bag'], ['souq', 'tag'], ['desert', 'compass'], ['family', 'user'], ['concert', 'ticket'], ['sport', 'flag'],
] as const;

export default function Onboarding() {
  const { profile, update, setOnboarded } = useSession();
  const [step, setStep] = useState(0);
  const [lang, setLang] = useState<Locale>(profile?.locale ?? 'en');
  const [picked, setPicked] = useState<string[]>(profile?.interests ?? []);
  const [type, setType] = useState<'resident' | 'tourist'>(profile?.user_type ?? 'resident');
  const [kids, setKids] = useState(profile?.has_kids ?? false);
  const [busy, setBusy] = useState(false);

  if (step === 0) {
    return (
      <Screen bottomNav={false}>
        <View style={{ alignItems: 'center', gap: 12, marginTop: 40 }}>
          <Mascot size={96} />
          <H size="h1">{t('meetWayla')}</H>
          <P sub style={{ textAlign: 'center' }}>{t('meetSub')}</P>
        </View>
        <View style={[s.row, { justifyContent: 'center' }]}>
          {(['en', 'ar', 'ml'] as Locale[]).map((l) => <Pill key={l} label={l === 'en' ? 'English' : l === 'ar' ? 'العربية' : 'Manglish'} active={lang === l} onPress={() => { setLang(l); setLocale(l); }} />)}
        </View>
        <Btn title={t('continue')} onPress={() => setStep(1)} />
      </Screen>
    );
  }
  const finish = async () => {
    setBusy(true);
    try {
      await update({ locale: lang, interests: picked, user_type: type, has_kids: kids });
      await setOnboarded();
      router.replace('/location');
    } finally { setBusy(false); }
  };
  return (
    <Screen bottomNav={false}>
      <H size="h1">{t('onboardTitle')}</H>
      <P sub>{t('onboardSub')}</P>
      <View style={[s.row, { flexWrap: 'wrap' }]}>
        {INTERESTS.map(([k, icon]) => <Pill key={k} label={k[0].toUpperCase() + k.slice(1)} icon={icon} active={picked.includes(k)} onPress={() => setPicked((x) => (x.includes(k) ? x.filter((y) => y !== k) : [...x, k]))} />)}
      </View>
      <Text style={{ fontWeight: '700', fontSize: F.h3, color: C.text }}>You are…</Text>
      <View style={[s.row, { flexWrap: 'wrap' }]}>
        <Pill label={t('resident')} active={type === 'resident'} onPress={() => setType('resident')} />
        <Pill label={t('tourist')} active={type === 'tourist'} onPress={() => setType('tourist')} />
        <Pill label={t('kids')} icon="user" active={kids} onPress={() => setKids(!kids)} />
      </View>
      <Btn title={t('continue')} onPress={finish} loading={busy} disabled={!picked.length} />
    </Screen>
  );
}
