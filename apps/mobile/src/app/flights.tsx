import React, { useState } from 'react';
import { ActivityIndicator, Alert, Linking, Text, TextInput, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { api } from '@/lib/api';
import { t } from '@/lib/i18n';
import { C, F } from '@/lib/theme';
import { Btn, Card, H, P, Pill, Screen, s } from '@/components/ui';
import { IconDot } from '@/components/Icon';

const CITIES = ['Kochi', 'Kozhikode', 'Kannur', 'Trivandrum', 'Mumbai', 'Delhi', 'Chennai', 'Hyderabad', 'Karachi', 'Dhaka', 'Kathmandu', 'Manila'];
const months = () => Array.from({ length: 6 }, (_, i) => { const d = new Date(); d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() + i); return d.toISOString().slice(0, 7); });

export default function Flights() {
  const p = useLocalSearchParams<{ to?: string; month?: string }>();
  const [to, setTo] = useState(p.to ?? 'Kochi');
  const [month, setMonth] = useState(p.month ?? months()[1]);
  const [res, setRes] = useState<Awaited<ReturnType<typeof api.flights>> | null>(null);
  const [busy, setBusy] = useState(false);
  const search = async () => {
    setBusy(true);
    try { setRes(await api.flights(to, month)); } catch { Alert.alert(t('error')); } finally { setBusy(false); }
  };
  const days = res ? Object.entries(res.byDay).sort(([a], [b]) => a.localeCompare(b)) : [];
  const min = days.length ? Math.min(...days.map(([, v]) => v)) : 0;
  const max = days.length ? Math.max(...days.map(([, v]) => v)) : 0;
  return (
    <Screen bottomNav={false}>
      <H size="h1">✈️ {t('flightsHome')}</H>
      <Card>
        <P small sub>{t('to')}</P>
        <TextInput value={to} onChangeText={setTo} style={{ minHeight: 46, borderWidth: 1, borderColor: C.line2, borderRadius: 12, paddingHorizontal: 12, fontSize: F.body }} accessibilityLabel={t('to')} />
        <View style={[s.row, { flexWrap: 'wrap' }]}>{CITIES.map((c) => <Pill key={c} label={c} active={c === to} onPress={() => setTo(c)} />)}</View>
        <P small sub>{t('month')}</P>
        <View style={[s.row, { flexWrap: 'wrap' }]}>{months().map((m) => <Pill key={m} label={m} active={m === month} onPress={() => setMonth(m)} />)}</View>
        <Btn title={t('search')} icon="plane" onPress={search} loading={busy} />
      </Card>
      {busy ? <ActivityIndicator color={C.maroon} /> : null}
      {res ? (
        <>
          {days.length ? (
            <Card>
              <Text style={{ fontWeight: '700' }}>Price by day</Text>
              <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 3, height: 70 }}>
                {days.map(([d, v]) => <View key={d} accessibilityLabel={`${d} QAR ${v}`} style={{ flex: 1, height: 12 + (max > min ? ((v - min) / (max - min)) * 56 : 28), borderRadius: 4, backgroundColor: v === min ? C.good : C.line2 }} />)}
              </View>
              <P small sub>Green = cheapest day (QAR {min})</P>
            </Card>
          ) : null}
          {res.fares.slice(0, 8).map((f, i) => (
            <Card key={i} style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
              <IconDot name="plane" fg="#1F5FA8" bg="#E7F1FB" size={40} />
              <View style={{ flex: 1 }}>
                <Text style={{ fontWeight: '700', fontSize: F.h3 }}>QAR {f.priceQar}</Text>
                <P small sub>{f.airline} · {f.transfers ? `${f.transfers} stop` : 'direct'} · {new Date(f.departAt).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })}{f.durationMin ? ` · ${Math.floor(f.durationMin / 60)}h ${f.durationMin % 60}m` : ''}</P>
              </View>
              <Btn title="Book ↗" kind="soft" onPress={() => Linking.openURL(f.bookingUrl)} />
            </Card>
          ))}
          {!res.fares.length ? <P sub>No recent fares for that month yet. Try another month.</P> : null}
          <Btn title="Alert me when it gets cheaper" kind="ghost" icon="bell" onPress={() => router.push({ pathname: '/wayla', params: { q: `Set a fare alert for Doha to ${to} in ${month} under QAR ${Math.max(100, Math.round((min || 1000) * 0.9))}` } })} />
          <P small sub>{t('farePriceNote')}</P>
        </>
      ) : null}
    </Screen>
  );
}
