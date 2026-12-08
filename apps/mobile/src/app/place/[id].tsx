import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Image, Linking, ScrollView, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { api } from '@/lib/api';
import { locale } from '@/lib/i18n';
import { C, F } from '@/lib/theme';
import { Btn, Card, H, P, Screen, s } from '@/components/ui';
import { Icon } from '@/components/Icon';

export default function Place() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [p, setP] = useState<Awaited<ReturnType<typeof api.place>> | null>(null);
  const [err, setErr] = useState(false);
  useEffect(() => { api.place(id, locale() === 'ar' ? 'ar' : 'en').then(setP).catch(() => setErr(true)); }, [id]);
  if (err) return <Screen bottomNav={false}><P sub>Could not load this place right now.</P></Screen>;
  if (!p) return <Screen bottomNav={false}><ActivityIndicator color={C.maroon} /></Screen>;
  return (
    <Screen bottomNav={false}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
        {p.photos.map((ph) => (
          <View key={ph.url}>
            <Image source={{ uri: ph.url }} style={{ width: 280, height: 180, borderRadius: 18 }} accessibilityIgnoresInvertColors />
            {ph.by ? <Text style={{ fontSize: 10, color: C.faint }}>Photo: {ph.by} · Google Maps</Text> : null}
          </View>
        ))}
      </ScrollView>
      <H size="h1">{p.name}</H>
      <View style={s.row}>
        {p.rating ? <><Icon name="star" size={16} color={C.goldDeep} /><Text style={{ fontWeight: '700' }}>{p.rating.toFixed(1)}</Text><P small sub>({p.ratingCount} reviews)</P></> : null}
        {p.openNow !== undefined ? <Text style={{ color: p.openNow ? C.good : C.bad, fontWeight: '600' }}>{p.openNow ? 'Open now' : 'Closed now'}</Text> : null}
      </View>
      {p.summary ? <P>{p.summary}</P> : null}
      {p.hours.length ? <Card>{p.hours.map((h) => <P small key={h}>{h}</P>)}</Card> : null}
      <Btn title="Plan a visit with Wayla" icon="chat" onPress={() => router.push({ pathname: '/wayla', params: { q: `Plan a visit to ${p.name} for me` } })} />
      {p.mapsUrl ? <Btn title="Open in Google Maps" kind="ghost" icon="pin" onPress={() => Linking.openURL(p.mapsUrl!)} /> : null}
      <Text style={{ fontSize: F.tiny, color: C.faint }}>Info from Google Maps, live</Text>
    </Screen>
  );
}
