import React, { useCallback, useEffect, useState } from 'react';
import { Alert, Text, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { api, type PingResult, type ReplanOpt, type Stop } from '@/lib/api';
import { supabase } from '@/lib/supabase';
import { currentPos, startTracking, stopTracking } from '@/lib/location';
import { registerPush } from '@/lib/push';
import { t } from '@/lib/i18n';
import { C, F } from '@/lib/theme';
import { Btn, Card, H, P, Screen, s } from '@/components/ui';
import { IconDot } from '@/components/Icon';
import { Mascot } from '@/components/Mascot';

const clock = (iso?: string) => (iso ? new Date(iso).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Qatar' }) : '');

export default function Trip() {
  const [stops, setStops] = useState<Stop[]>([]);
  const [active, setActive] = useState(false);
  const [planId, setPlanId] = useState<string>();
  const [prompt, setPrompt] = useState<{ text: string; options: ReplanOpt[] } | null>(null);
  const [lastChange, setLastChange] = useState<number>();
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const { data: s } = await supabase.auth.getSession();
    if (!s.session) return;
    const { data: trip } = await supabase.from('trips').select('plan_id').eq('user_id', s.session.user.id).is('ended_at', null).maybeSingle();
    const pid = trip?.plan_id ?? (await supabase.from('plans').select('id').eq('user_id', s.session.user.id).eq('status', 'approved').order('plan_date', { ascending: false }).limit(1).maybeSingle()).data?.id;
    setActive(!!trip);
    setPlanId(pid);
    if (pid) {
      const { data } = await supabase.from('plan_stops').select('*').eq('plan_id', pid).order('seq');
      setStops((data ?? []).map((r) => ({ seq: r.seq, name: r.name, lat: r.lat, lng: r.lng, plannedStart: r.planned_start, plannedEnd: r.planned_end, leaveBy: r.leave_by ?? undefined, status: r.status, checks: r.checks ?? [], travelMinFromPrev: r.travel_min_from_prev ?? 0 })));
    }
  }, []);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  const onPing = useCallback((r: PingResult | null) => {
    if (!r) return;
    setStops(r.stops);
    if (r.options?.length && r.prompt) setPrompt({ text: r.prompt, options: r.options });
    if (r.done) { setActive(false); stopTracking(); }
  }, []);

  // when opened while a trip runs, ping once so prompts show immediately
  useEffect(() => {
    if (!active) return;
    (async () => { const p = await currentPos(); if (p) onPing(await api.tripPing(p.lat, p.lng, p.accuracyM).catch(() => null)); })();
  }, [active, onPing]);

  const start = async () => {
    if (!planId) return;
    setBusy(true);
    try {
      await registerPush().catch(() => false);
      const r = await api.tripStart(planId);
      setStops(r.stops);
      const mode = await startTracking(onPing);
      if (mode === 'denied') Alert.alert('Wayla', 'Without location I cannot mark stops as covered, but I will still remind you when to leave.');
      setActive(true);
    } catch { Alert.alert(t('error')); } finally { setBusy(false); }
  };
  const end = async () => { await stopTracking(); await api.tripEnd().catch(() => {}); setActive(false); setPrompt(null); load(); };
  const decide = async (o: ReplanOpt) => {
    setBusy(true);
    try { const r = await api.tripDecide(o.id); setStops(r.stops); setLastChange(r.changeId); setPrompt(null); }
    catch { Alert.alert('Wayla', 'Your plan changed meanwhile. Pulling the latest…'); load(); } finally { setBusy(false); }
  };
  const undo = async () => { if (!lastChange) return; const r = await api.tripUndo(lastChange).catch(() => null); if (r) setStops(r.stops); setLastChange(undefined); };

  if (!planId) {
    return (
      <Screen>
        <H size="h1">{t('trip')}</H>
        <Card style={{ alignItems: 'center', paddingVertical: 28 }}>
          <Mascot size={56} />
          <H>{t('noTrip')}</H>
          <P sub style={{ textAlign: 'center' }}>{t('noTripSub')}</P>
          <Btn title={t('planWeekend')} onPress={() => router.push({ pathname: '/wayla', params: { q: 'Help me plan this weekend' } })} />
        </Card>
      </Screen>
    );
  }

  const done = stops.filter((x) => x.status === 'covered' || x.status === 'skipped').length;
  return (
    <Screen>
      <View style={[s.row, { justifyContent: 'space-between' }]}>
        <H size="h1">{t('trip')}</H>
        <Text style={{ color: C.sub }}>{done} of {stops.length}</Text>
      </View>
      <View style={{ height: 6, borderRadius: 3, backgroundColor: C.line }}><View style={{ width: `${stops.length ? (done / stops.length) * 100 : 0}%`, height: 6, borderRadius: 3, backgroundColor: C.good }} /></View>

      {prompt ? (
        <Card style={{ borderColor: '#EED9A8', backgroundColor: '#FFFBF2' }}>
          <View style={s.row}><Mascot size={30} /><P style={{ flex: 1 }}>{prompt.text}</P></View>
          {prompt.options.map((o, i) => (
            <Btn key={o.id} title={o.title} kind={i === 0 ? 'primary' : 'soft'} onPress={() => decide(o)} loading={busy} />
          ))}
          {prompt.options.map((o) => <P key={o.id + 's'} small sub>{o.title}: {o.summary}</P>)}
        </Card>
      ) : null}
      {lastChange ? <Btn title={t('undo')} kind="ghost" icon="undo" onPress={undo} /> : null}

      {stops.map((st) => {
        const covered = st.status === 'covered';
        const here = st.status === 'arrived';
        return (
          <Card key={st.seq} style={{ flexDirection: 'row', gap: 12, alignItems: 'center', opacity: st.status === 'skipped' ? 0.5 : 1 }}>
            <IconDot name={covered ? 'check' : here ? 'pin' : 'clock'} fg={covered ? C.good : here ? C.maroon : C.sub} bg={covered ? C.goodBg : here ? '#F8EEF1' : C.plainBg} size={38} />
            <View style={{ flex: 1 }}>
              <Text style={{ fontWeight: '700', fontSize: F.h3, textDecorationLine: st.status === 'skipped' ? 'line-through' : 'none' }}>{st.name}</Text>
              <P small sub>{clock(st.plannedStart)} – {clock(st.plannedEnd)}{st.leaveBy && !covered ? ` · ${t('leaveBy')} ${clock(st.leaveBy)}` : ''}</P>
            </View>
            {covered ? <Text style={{ color: C.good, fontWeight: '700', fontSize: F.small }}>{t('covered')}</Text> : null}
          </Card>
        );
      })}
      {active ? <Btn title={t('endTrip')} kind="ghost" onPress={end} /> : <Btn title={t('startTrip')} onPress={start} loading={busy} icon="route" />}
      <P small sub>Trip mode uses location only while the trip runs and shows a notification. End the trip any time.</P>
    </Screen>
  );
}
