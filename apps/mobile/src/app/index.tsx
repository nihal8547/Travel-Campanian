import React, { useCallback, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, Text, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Circle, Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { IconDot, Icon } from '@/components/Icon';
import { Mascot } from '@/components/Mascot';
import { Appear, Float, PressableScale } from '@/components/Motion';
import { api } from '@/lib/api';
import { useSession } from '@/lib/session';
import { useLiveLocation } from '@/lib/liveLocation';
import { C, F, R, shadow } from '@/lib/theme';
import { t } from '@/lib/i18n';

const ask = (q: string) => router.push({ pathname: '/wayla', params: { q } });

type Ev = Awaited<ReturnType<typeof api.events>>[number];

const MOODS = [
  { e: '🏖️', label: 'Beach', q: 'Best beach to go today, with weather and traffic' },
  { e: '🍽️', label: 'Food', q: 'Best food spots near me right now' },
  { e: '🕌', label: 'Culture', q: 'Culture spots worth visiting today' },
  { e: '🛍️', label: 'Malls', q: 'Which mall is best to visit now, with traffic' },
  { e: '👨‍👩‍👧', label: 'Kids', q: 'Fun places for kids today' },
  { e: '🏜️', label: 'Desert', q: 'Desert trip this weekend, what do I need to know?' },
];

const TILES = [
  { icon: 'pin', fg: C.brand, bg: C.brandSoft, title: () => t('hereNow'), sub: () => 'Best spots around you', go: () => ask("I'm here now, what's good around me for the next 2 hours?") },
  { icon: 'cal', fg: C.good, bg: C.goodBg, title: () => t('planWeekend'), sub: () => 'Checked plan in 1 tap', go: () => ask('Help me plan this weekend') },
  { icon: 'sparkle', fg: '#0F766E', bg: '#E2F4F1', title: () => t('events'), sub: () => 'Found live, updated daily', go: () => router.push('/explore') },
  { icon: 'tag', fg: C.goldDeep, bg: '#FCEFD0', title: () => t('offers'), sub: () => 'Verified deals', go: () => router.push({ pathname: '/explore', params: { tab: 'offers' } }) },
];

const IDEAS = [
  { e: '🌅', q: 'Best sunset spot today?' },
  { e: '💸', q: 'Free things to do this Friday' },
  { e: '🚇', q: 'Metro-friendly evening plan' },
];

function dohaHour() { return (new Date().getUTCHours() + 3) % 24; }
function greeting() {
  const h = dohaHour();
  return h < 5 ? 'Good night' : h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
}
const dayLabel = (iso: string) => new Date(iso).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'Asia/Qatar' });
const timeLabel = (iso: string) => new Date(iso).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Qatar' });

function Section({ title, action, onAction, children }: { title: string; action?: string; onAction?: () => void; children: React.ReactNode }) {
  return (
    <View style={{ gap: 10 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <Text style={{ fontSize: F.h3, fontWeight: '700', color: C.text }}>{title}</Text>
        {action ? <PressableScale onPress={onAction} hitSlop={10} accessibilityRole="button"><Text style={{ fontSize: F.small, color: C.brand, fontWeight: '600' }}>{action}</Text></PressableScale> : null}
      </View>
      {children}
    </View>
  );
}

function TopBar({ unread, area }: { unread: number; area?: string }) {
  const live = useLiveLocation();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
      <Float amp={3}><Mascot size={36} /></Float>
      <View style={{ flex: 1 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
          {live?.granted ? <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: C.good }} /> : null}
          <Text style={{ fontSize: F.tiny, color: C.faint }}>{live?.granted ? 'Live location' : 'Tap to turn on location'}</Text>
        </View>
        <PressableScale onPress={() => router.push('/location')} style={{ flexDirection: 'row', alignItems: 'center', gap: 4, maxWidth: '100%', paddingRight: 8 }} accessibilityRole="button" accessibilityLabel="Change location">
          <Icon name="pin" size={14} color={C.brand} />
          <Text numberOfLines={1} style={{ flexShrink: 1, fontSize: F.body, fontWeight: "700", color: C.text }}>{live?.granted && live.area ? live.area : area ? `${area}, Doha` : 'Doha, Qatar'}</Text>
        </PressableScale>
      </View>
      <PressableScale onPress={() => router.push('/inbox')} accessibilityRole="button" accessibilityLabel="Notifications"
        style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: C.card, borderWidth: 1, borderColor: C.line, alignItems: 'center', justifyContent: 'center' }}>
        <Icon name="bell" size={20} color={C.text} />
        {unread > 0 ? <View style={{ position: 'absolute', top: 9, right: 10, width: 9, height: 9, borderRadius: 5, backgroundColor: '#E5484D', borderWidth: 1.5, borderColor: C.card }} /> : null}
      </PressableScale>
    </View>
  );
}

function Hero({ name }: { name?: string }) {
  const hot = (() => { const m = new Date().getUTCMonth(); const h = dohaHour(); return m >= 4 && m <= 8 && h >= 10 && h < 16; })();
  return (
    <View style={{ borderRadius: 26, overflow: 'hidden', ...shadow, shadowOpacity: 0.14, shadowRadius: 18 }}>
      <Svg style={{ position: 'absolute', width: '100%', height: '100%' }}>
        <Defs>
          <LinearGradient id="g" x1="0" y1="0" x2="1" y2="1">
            <Stop offset="0" stopColor="#3B7BF0" />
            <Stop offset="1" stopColor={C.brandDark} />
          </LinearGradient>
        </Defs>
        <Rect width="100%" height="100%" fill="url(#g)" />
        <Circle cx="95%" cy="5%" r="95" fill="#FFFFFF" opacity={0.08} />
        <Circle cx="70%" cy="110%" r="80" fill="#FFFFFF" opacity={0.06} />
      </Svg>
      <View style={{ padding: 18, gap: 14 }}>
        <View style={{ gap: 4 }}>
          <Text style={{ color: '#DCE7FF', fontSize: F.small }}>{greeting()}{name ? `, ${name}` : ''} 👋</Text>
          <Text style={{ color: '#fff', fontSize: 27, fontWeight: '700', letterSpacing: -0.4, lineHeight: 33 }}>Where to today?</Text>
        </View>
        <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
          {[['🌦️', 'Live weather'], ['🚗', 'Traffic'], ['⭐', 'Top rated']].map(([e, l]) => (
            <View key={l} style={{ flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: 'rgba(255,255,255,0.16)', borderRadius: 999, paddingHorizontal: 10, paddingVertical: 5 }}>
              <Text style={{ fontSize: 12 }}>{e}</Text>
              <Text style={{ color: '#fff', fontSize: F.tiny, fontWeight: '600' }}>{l}</Text>
            </View>
          ))}
        </View>
        {hot ? <Text style={{ color: '#FFE2A8', fontSize: F.tiny }}>☀️ Hot hours now. Wayla will pick indoor spots until 4 PM.</Text> : null}
        <PressableScale onPress={() => router.push('/wayla')} accessibilityRole="search" accessibilityLabel={t('askWayla')}
          style={({ pressed }) => ({ minHeight: 54, borderRadius: 18, backgroundColor: '#fff', flexDirection: 'row', alignItems: 'center', paddingLeft: 14, paddingRight: 8, gap: 10, opacity: pressed ? 0.92 : 1 })}>
          <Icon name="sparkle" color={C.brand} size={20} />
          <Text style={{ flex: 1, color: C.faint, fontSize: F.body }}>{t('askWayla')}</Text>
          <View style={{ width: 38, height: 38, borderRadius: 19, backgroundColor: C.brand, alignItems: 'center', justifyContent: 'center' }}>
            <Icon name="mic" color="#fff" size={18} />
          </View>
        </PressableScale>
      </View>
    </View>
  );
}

function EventCard({ e }: { e: Ev }) {
  return (
    <PressableScale onPress={() => ask(`Tell me about "${e.title_en}" at ${e.venue_name}: time, tickets, weather and how to get there`)} accessibilityRole="button" accessibilityLabel={e.title_en}
      style={({ pressed }) => ({ width: 220, backgroundColor: C.card, borderRadius: R.card, borderWidth: 1, borderColor: C.line, padding: 14, gap: 8, ...shadow, opacity: pressed ? 0.85 : 1 })}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <View style={{ backgroundColor: C.brandSoft, borderRadius: 10, paddingHorizontal: 8, paddingVertical: 4 }}>
          <Text style={{ color: C.brand, fontSize: F.tiny, fontWeight: '700' }}>{dayLabel(e.starts_at)}</Text>
        </View>
        <Text style={{ fontSize: F.tiny, color: e.is_free ? C.good : C.sub, fontWeight: '600' }}>{e.is_free ? 'Free' : e.price_min_qar ? `From QAR ${e.price_min_qar}` : ''}</Text>
      </View>
      <Text numberOfLines={2} style={{ fontSize: F.body, fontWeight: '700', color: C.text, lineHeight: 20 }}>{e.title_en}</Text>
      <View style={{ gap: 4 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}><Icon name="clock" size={13} color={C.sub} /><Text style={{ fontSize: F.tiny, color: C.sub }}>{timeLabel(e.starts_at)}</Text></View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}><Icon name="pin" size={13} color={C.sub} /><Text numberOfLines={1} style={{ flex: 1, fontSize: F.tiny, color: C.sub }}>{e.venue_name}</Text></View>
        {e.nearest_metro ? <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}><Icon name="train" size={13} color={C.sub} /><Text numberOfLines={1} style={{ flex: 1, fontSize: F.tiny, color: C.sub }}>{e.nearest_metro}</Text></View> : null}
      </View>
    </PressableScale>
  );
}

export default function Home() {
  const { profile } = useSession();
  const [events, setEvents] = useState<Ev[]>([]);
  const [unread, setUnread] = useState(0);
  const [trip, setTrip] = useState<{ id: string; title: string } | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    const from = new Date(); const to = new Date(Date.now() + 7 * 864e5);
    await Promise.all([
      api.events(from.toISOString(), to.toISOString()).then((d) => setEvents(d.slice(0, 8))).catch(() => {}),
      api.notifications().then((d) => setUnread(d.unread)).catch(() => {}),
      api.tripCurrent().then((d) => setTrip(d.active ? d.plan : null)).catch(() => {}),
    ]);
  }, []);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: C.bg }} edges={['top']}>
      <ScrollView contentContainerStyle={{ padding: 18, paddingBottom: 120, gap: 20 }}
        refreshControl={<RefreshControl refreshing={refreshing} tintColor={C.brand} colors={[C.brand]} onRefresh={async () => { setRefreshing(true); await load(); setRefreshing(false); }} />}>
        <Appear i={0}><TopBar unread={unread} area={profile?.home_area_name ?? undefined} /></Appear>
        <Appear i={1}><Hero name={profile?.display_name?.split(' ')[0] || undefined} /></Appear>

        {trip ? (
          <PressableScale onPress={() => router.push('/trip')} accessibilityRole="button"
            style={{ flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: C.goodBg, borderRadius: R.card, padding: 14, borderWidth: 1, borderColor: '#CFE6DD' }}>
            <IconDot name="route" fg={C.good} bg="#fff" size={40} />
            <View style={{ flex: 1 }}>
              <Text style={{ fontSize: F.tiny, color: C.good, fontWeight: '700' }}>TRIP RUNNING</Text>
              <Text numberOfLines={1} style={{ fontSize: F.body, fontWeight: '700', color: C.text }}>{trip.title}</Text>
            </View>
            <Text style={{ color: C.good, fontSize: 20 }}>›</Text>
          </PressableScale>
        ) : null}

        <Appear i={2}><Section title="What's your mood?">
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10, paddingRight: 8 }} style={{ marginHorizontal: -2 }}>
            {MOODS.map((m) => (
              <PressableScale key={m.label} onPress={() => ask(m.q)} accessibilityRole="button" accessibilityLabel={m.label} style={{ alignItems: 'center', gap: 6, width: 64 }}>
                <View style={{ width: 58, height: 58, borderRadius: 20, backgroundColor: C.card, borderWidth: 1, borderColor: C.line, alignItems: 'center', justifyContent: 'center', ...shadow }}>
                  <Text style={{ fontSize: 24 }}>{m.e}</Text>
                </View>
                <Text style={{ fontSize: F.tiny, color: C.text, fontWeight: '600' }}>{m.label}</Text>
              </PressableScale>
            ))}
          </ScrollView>
        </Section></Appear>

        <Appear i={3}><Section title="Quick start" action="My plans" onAction={() => router.push('/history')}>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
            {TILES.map((x) => (
              <PressableScale key={x.icon} onPress={x.go} accessibilityRole="button" accessibilityLabel={x.title()}
                style={({ pressed }) => ({ width: '48.4%', backgroundColor: C.card, borderRadius: R.card, borderWidth: 1, borderColor: C.line, padding: 14, gap: 12, ...shadow, opacity: pressed ? 0.85 : 1 })}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                  <IconDot name={x.icon} fg={x.fg} bg={x.bg} size={42} />
                  <Text style={{ color: C.faint, fontSize: 18 }}>↗</Text>
                </View>
                <View style={{ gap: 2 }}>
                  <Text numberOfLines={1} style={{ fontWeight: '700', fontSize: F.body, color: C.text }}>{x.title()}</Text>
                  <Text numberOfLines={1} style={{ fontSize: F.tiny, color: C.sub }}>{x.sub()}</Text>
                </View>
              </PressableScale>
            ))}
          </View>
        </Section></Appear>

        <Appear i={4}><Section title="Happening this week" action={events.length ? 'See all' : undefined} onAction={() => router.push('/explore')}>
          {events.length ? (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10, paddingRight: 8, paddingBottom: 4 }}>
              {events.map((e) => <EventCard key={e.id} e={e} />)}
            </ScrollView>
          ) : (
            <PressableScale onPress={() => ask('What events are happening in Qatar this week?')} accessibilityRole="button"
              style={{ flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: C.card, borderRadius: R.card, borderWidth: 1, borderColor: C.line, padding: 14 }}>
              <IconDot name="sparkle" fg={C.goldDeep} bg="#FBF3E0" size={40} />
              <Text style={{ flex: 1, fontSize: F.small, color: C.sub }}>Ask Wayla what's on this week: concerts, festivals, fireworks</Text>
            </PressableScale>
          )}
        </Section></Appear>

        <Appear i={5}><Section title="Try asking Wayla">
          <View style={{ gap: 8 }}>
            {IDEAS.map((x) => (
              <PressableScale key={x.q} onPress={() => ask(x.q)} accessibilityRole="button" accessibilityLabel={x.q}
                style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: pressed ? C.brandSoft : C.card, borderRadius: 16, borderWidth: 1, borderColor: C.line, paddingVertical: 12, paddingHorizontal: 14 })}>
                <Text style={{ fontSize: 18 }}>{x.e}</Text>
                <Text style={{ flex: 1, fontSize: F.small, color: C.text }}>{x.q}</Text>
                <Text style={{ color: C.brand, fontSize: 18 }}>›</Text>
              </PressableScale>
            ))}
          </View>
        </Section></Appear>
      </ScrollView>
    </SafeAreaView>
  );
}
