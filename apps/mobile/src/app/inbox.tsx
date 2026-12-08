import React, { useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { router } from 'expo-router';
import { api } from '@/lib/api';
import { C, F } from '@/lib/theme';
import { Card, H, P, Screen } from '@/components/ui';
import { IconDot } from '@/components/Icon';

type Item = Awaited<ReturnType<typeof api.notifications>>['items'][number];
const when = (iso: string) => new Date(iso).toLocaleString('en-GB', { timeZone: 'Asia/Qatar', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
const icon = (k: string) => (k === 'fare_alert' ? 'plane' : k.startsWith('trip') ? 'route' : k === 'event' ? 'cal' : 'tag');

/** Every notification is kept here too, so nothing is missed when push is off. */
export default function Inbox() {
  const [items, setItems] = useState<Item[] | null>(null);
  useEffect(() => {
    api.notifications().then((r) => { setItems(r.items); if (r.unread) api.markNotificationsRead().catch(() => {}); }).catch(() => setItems([]));
  }, []);
  return (
    <Screen bottomNav={false}>
      <H size="h1">Notifications</H>
      {items === null ? <P sub>…</P> : null}
      {items?.length === 0 ? <P sub>Nothing yet. Trip reminders, fare alerts and your Weekend Drop show up here.</P> : null}
      {items?.map((n) => (
        <Pressable key={n.id} onPress={() => { const u = n.data?.url; if (typeof u === 'string' && u.startsWith('/')) router.push(u as never); }}>
          <Card style={{ flexDirection: 'row', gap: 12, alignItems: 'flex-start', borderColor: n.read_at ? C.line : C.maroon }}>
            <IconDot name={icon(n.kind)} fg={C.maroon} bg="#F8EEF1" />
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={{ fontWeight: '700', fontSize: F.body, color: C.text }}>{n.title}</Text>
              <P sub small>{n.body}</P>
              <P sub small style={{ color: C.faint }}>{when(n.sent_at)}</P>
            </View>
          </Card>
        </Pressable>
      ))}
    </Screen>
  );
}
