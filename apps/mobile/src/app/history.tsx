import React, { useCallback, useState } from 'react';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { api } from '@/lib/api';
import { C, F } from '@/lib/theme';
import { Card, H, P, Pill, Screen } from '@/components/ui';
import { IconDot } from '@/components/Icon';

type PlanRow = Awaited<ReturnType<typeof api.plans>>[number];
type ChatRow = Awaited<ReturnType<typeof api.chats>>[number];

const day = (d: string) => new Date(`${d.slice(0, 10)}T12:00:00Z`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
const when = (iso: string) => new Date(iso).toLocaleString('en-GB', { timeZone: 'Asia/Qatar', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });

const STATUS: Record<string, { label: string; fg: string; bg: string }> = {
  approved: { label: 'Approved', fg: C.good, bg: C.goodBg },
  active: { label: 'Trip running', fg: C.good, bg: C.goodBg },
  completed: { label: 'Done', fg: C.sub, bg: C.plainBg },
  verified: { label: 'Checked, needs OK', fg: C.brand, bg: C.brandSoft },
  needs_review: { label: 'Needs review', fg: C.warn, bg: C.warnBg },
  draft: { label: 'Draft', fg: C.sub, bg: C.plainBg },
};

/** My plans and past Wayla chats, newest first. Tap to reopen. */
export default function History() {
  const params = useLocalSearchParams<{ tab?: string }>();
  const [tab, setTab] = useState<'plans' | 'chats'>(params.tab === 'chats' ? 'chats' : 'plans');
  const [plans, setPlans] = useState<PlanRow[] | null>(null);
  const [chats, setChats] = useState<ChatRow[] | null>(null);

  useFocusEffect(useCallback(() => {
    api.plans().then(setPlans).catch(() => setPlans([]));
    api.chats().then(setChats).catch(() => setChats([]));
  }, []));

  return (
    <Screen bottomNav={false}>
      <H size="h1">History</H>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Pill label="My plans" icon="route" active={tab === 'plans'} onPress={() => setTab('plans')} />
        <Pill label="Chats" icon="chat" active={tab === 'chats'} onPress={() => setTab('chats')} />
      </View>

      {tab === 'plans' ? (
        plans === null ? <ActivityIndicator color={C.brand} /> : plans.length === 0 ? (
          <P sub>No plans yet. Ask Wayla "Plan my weekend" and your checked plans will show here.</P>
        ) : plans.map((p) => {
          const st = STATUS[p.status] ?? STATUS.draft;
          return (
            <Pressable key={p.id} onPress={() => router.push(`/plan/${p.id}`)} accessibilityRole="button" accessibilityLabel={p.title}>
              <Card style={{ flexDirection: 'row', gap: 12, alignItems: 'flex-start' }}>
                <IconDot name="route" fg={C.brand} bg={C.brandSoft} size={40} />
                <View style={{ flex: 1, gap: 4 }}>
                  <Text numberOfLines={1} style={{ fontWeight: '700', fontSize: F.body, color: C.text }}>{p.title}</Text>
                  <Text style={{ fontSize: F.tiny, color: C.sub }}>📅 {day(p.plan_date)} · {p.stop_count} stops</Text>
                  {p.first_stops.length ? <Text numberOfLines={1} style={{ fontSize: F.tiny, color: C.faint }}>{p.first_stops.join(' → ')}</Text> : null}
                  <View style={{ alignSelf: 'flex-start', backgroundColor: st.bg, borderRadius: 8, paddingHorizontal: 8, paddingVertical: 3, marginTop: 2 }}>
                    <Text style={{ fontSize: F.tiny, color: st.fg, fontWeight: '700' }}>{st.label}</Text>
                  </View>
                </View>
                <Text style={{ color: C.faint, fontSize: 20 }}>›</Text>
              </Card>
            </Pressable>
          );
        })
      ) : (
        chats === null ? <ActivityIndicator color={C.brand} /> : chats.length === 0 ? (
          <P sub>No chats yet. Your conversations with Wayla will show here.</P>
        ) : chats.map((c) => (
          <Pressable key={c.id} onPress={() => router.push({ pathname: '/wayla', params: { session: c.id } })} accessibilityRole="button" accessibilityLabel={c.title ?? 'Chat'}>
            <Card style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
              <IconDot name="chat" fg={C.brand} bg={C.brandSoft} size={40} />
              <View style={{ flex: 1, gap: 2 }}>
                <Text numberOfLines={1} style={{ fontWeight: '700', fontSize: F.body, color: C.text }}>{c.title ?? 'Chat with Wayla'}</Text>
                <Text style={{ fontSize: F.tiny, color: C.sub }}>{when(c.last_at ?? c.created_at)} · {c.message_count} messages</Text>
              </View>
              <Text style={{ color: C.faint, fontSize: 20 }}>›</Text>
            </Card>
          </Pressable>
        ))
      )}
    </Screen>
  );
}
