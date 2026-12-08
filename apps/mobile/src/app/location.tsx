import React, { useEffect, useState } from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import { askForeground } from '@/lib/location';
import { useSession } from '@/lib/session';
import { supabase } from '@/lib/supabase';
import { t } from '@/lib/i18n';
import { C } from '@/lib/theme';
import { Btn, Card, H, P, Pill, Screen, s } from '@/components/ui';
import { IconDot } from '@/components/Icon';

// Prominent disclosure shown BEFORE the system permission dialog (Google Play User Data policy).
export default function LocationScreen() {
  const { update } = useSession();
  const [manual, setManual] = useState(false);
  const [areas, setAreas] = useState<{ id: number; name_en: string }[]>([]);
  useEffect(() => { if (manual) supabase.from('areas').select('id,name_en').order('name_en').then(({ data }) => setAreas(data ?? [])); }, [manual]);

  const allow = async () => {
    const ok = await askForeground();
    if (ok) await update({ location_consent_at: new Date().toISOString() });
    if (ok) router.replace('/'); else setManual(true);
  };
  return (
    <Screen bottomNav={false}>
      <View style={{ alignItems: 'center', marginTop: 30 }}><IconDot name="pin" fg={C.maroon} bg="#F8EEF1" size={84} /></View>
      <H size="h1">{t('locTitle')}</H>
      <P sub>{t('locBody')}</P>
      {!manual ? (
        <>
          <Btn title={t('locAllow')} onPress={allow} icon="pin" />
          <Btn title={t('locManual')} kind="ghost" onPress={() => setManual(true)} />
        </>
      ) : (
        <Card>
          <P small sub>Pick your area. You can turn on location later in settings.</P>
          <View style={[s.row, { flexWrap: 'wrap' }]}>
            {areas.map((a) => <Pill key={a.id} label={a.name_en} onPress={async () => { await update({ home_area_id: a.id }); router.replace('/'); }} />)}
          </View>
          <Btn title="Skip for now" kind="ghost" onPress={() => router.replace('/')} />
        </Card>
      )}
    </Screen>
  );
}
