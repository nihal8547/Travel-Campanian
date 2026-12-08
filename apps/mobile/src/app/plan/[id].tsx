import React, { useEffect, useState } from 'react';
import { Alert, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { supabase } from '@/lib/supabase';
import { api, type Check } from '@/lib/api';
import { t } from '@/lib/i18n';
import { C, F } from '@/lib/theme';
import { Btn, Card, H, P, Screen } from '@/components/ui';
import { CheckRow } from '@/components/Cards';

interface Row { seq: number; name: string; planned_start: string; planned_end: string; checks: Check[] }
const clock = (iso: string) => new Date(iso).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Qatar' });

export default function PlanDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [plan, setPlan] = useState<{ title: string; status: string; plan_date: string; verify_rounds: number } | null>(null);
  const [stops, setStops] = useState<Row[]>([]);
  const [busy, setBusy] = useState(false);
  const load = async () => {
    const { data } = await supabase.from('plans').select('title,status,plan_date,verify_rounds').eq('id', id).single();
    setPlan(data);
    const { data: st } = await supabase.from('plan_stops').select('seq,name,planned_start,planned_end,checks').eq('plan_id', id).order('seq');
    setStops((st as Row[]) ?? []);
  };
  useEffect(() => { load(); }, [id]); // eslint-disable-line react-hooks/exhaustive-deps
  const act = async (a: 'approve' | 'reverify' | 'cancel') => {
    setBusy(true);
    try { await api.plan(a, id); await load(); if (a === 'cancel') router.back(); } catch { Alert.alert(t('error')); } finally { setBusy(false); }
  };
  if (!plan) return <Screen bottomNav={false}><P sub>…</P></Screen>;
  return (
    <Screen bottomNav={false}>
      <H size="h1">{plan.title}</H>
      <P sub>{plan.plan_date} · {plan.status === 'approved' ? '✅ approved' : plan.status} · checked {plan.verify_rounds}×</P>
      {stops.map((s) => (
        <Card key={s.seq}>
          <Text style={{ fontWeight: '700', fontSize: F.h3 }}>{clock(s.planned_start)} · {s.name}</Text>
          {(s.checks ?? []).map((c) => <CheckRow key={c.key} c={c} />)}
        </Card>
      ))}
      <View style={{ gap: 10 }}>
        {plan.status === 'approved' ? <Btn title={t('startTrip')} icon="route" onPress={() => router.replace('/trip')} /> : <Btn title={t('approve')} onPress={() => act('approve')} loading={busy} />}
        <Btn title={t('reverify')} kind="soft" onPress={() => act('reverify')} loading={busy} />
        <Btn title={t('cancel')} kind="ghost" onPress={() => act('cancel')} />
      </View>
      <P small sub style={{ color: C.faint }}>Hours, ratings and traffic come from Google Maps and can change. Wayla re-checks before you leave.</P>
    </Screen>
  );
}
