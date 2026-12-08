import React from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { router } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Circle, Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { IconDot, Icon } from '@/components/Icon';
import { Mascot } from '@/components/Mascot';
import { C, F, R, shadow } from '@/lib/theme';
import { t } from '@/lib/i18n';

const ask = (q: string) => router.push({ pathname: '/wayla', params: { q } });

const TILES = [
  { icon: 'pin', fg: C.brand, bg: C.brandSoft, title: () => t('hereNow'), sub: () => t('hereNowSub'), go: () => ask("I'm here now, what's good around me for the next 2 hours?") },
  { icon: 'cal', fg: C.good, bg: C.goodBg, title: () => t('planWeekend'), sub: () => 'Beach, food, family', go: () => ask('Help me plan this weekend') },
  { icon: 'sparkle', fg: C.goldDeep, bg: '#FBF3E0', title: () => t('events'), sub: () => 'Concerts, festivals', go: () => router.push('/explore') },
  { icon: 'plane', fg: '#0F766E', bg: '#E2F4F1', title: () => t('flightsHome'), sub: () => 'Cheapest from Doha', go: () => router.push('/flights') },
];

const IDEAS = [
  { e: '🌅', q: 'Best sunset spot today?' },
  { e: '🍽️', q: 'Cheap good dinner near me' },
  { e: '👨‍👩‍👧', q: 'Indoor fun for kids this weekend' },
  { e: '🚇', q: 'Metro-friendly evening plan' },
];

function greeting() {
  const h = (new Date().getUTCHours() + 3) % 24; // Doha time
  return h < 5 ? 'Good night' : h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
}

function Hero() {
  return (
    <View style={{ borderRadius: 26, overflow: 'hidden', ...shadow, shadowOpacity: 0.12 }}>
      <Svg style={{ position: 'absolute', width: '100%', height: '100%' }}>
        <Defs>
          <LinearGradient id="g" x1="0" y1="0" x2="1" y2="1">
            <Stop offset="0" stopColor="#2F6FE4" />
            <Stop offset="1" stopColor={C.brandDark} />
          </LinearGradient>
        </Defs>
        <Rect width="100%" height="100%" fill="url(#g)" />
        <Circle cx="92%" cy="8%" r="90" fill="#FFFFFF" opacity={0.07} />
        <Circle cx="78%" cy="105%" r="70" fill="#FFFFFF" opacity={0.06} />
      </Svg>
      <View style={{ padding: 18, gap: 16 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <View style={{ flex: 1, gap: 4 }}>
            <Text style={{ color: '#DCE7FF', fontSize: F.small }}>{greeting()} 👋</Text>
            <Text style={{ color: '#fff', fontSize: F.h1, fontWeight: '700', letterSpacing: -0.3 }}>Where to today?</Text>
            <Text style={{ color: '#C9D8FA', fontSize: F.small }}>Live weather, traffic and best spots in one answer</Text>
          </View>
          <Mascot size={58} />
        </View>
        <Pressable onPress={() => router.push('/wayla')} accessibilityRole="search" accessibilityLabel={t('askWayla')}
          style={({ pressed }) => ({ minHeight: 54, borderRadius: 18, backgroundColor: '#fff', flexDirection: 'row', alignItems: 'center', paddingHorizontal: 14, gap: 10, opacity: pressed ? 0.92 : 1 })}>
          <Icon name="sparkle" color={C.brand} size={20} />
          <Text style={{ flex: 1, color: C.faint, fontSize: F.body }}>{t('askWayla')}</Text>
          <View style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: C.brandSoft, alignItems: 'center', justifyContent: 'center' }}>
            <Icon name="mic" color={C.brand} size={18} />
          </View>
        </Pressable>
      </View>
    </View>
  );
}

export default function Home() {
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: C.bg }} edges={['top']}>
      <ScrollView contentContainerStyle={{ padding: 18, paddingBottom: 120, gap: 18 }}>
        <Hero />

        <View style={{ gap: 10 }}>
          <Text style={{ fontSize: F.h3, fontWeight: '700', color: C.text }}>Quick start</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
            {TILES.map((x) => (
              <Pressable key={x.icon} onPress={x.go} accessibilityRole="button" accessibilityLabel={x.title()}
                style={({ pressed }) => ({ width: '48.4%', backgroundColor: C.card, borderRadius: R.card, borderWidth: 1, borderColor: C.line, padding: 14, gap: 10, ...shadow, opacity: pressed ? 0.85 : 1 })}>
                <IconDot name={x.icon} fg={x.fg} bg={x.bg} size={42} />
                <View style={{ gap: 2 }}>
                  <Text numberOfLines={1} style={{ fontWeight: '700', fontSize: F.body, color: C.text }}>{x.title()}</Text>
                  <Text numberOfLines={1} style={{ fontSize: F.tiny, color: C.sub }}>{x.sub()}</Text>
                </View>
              </Pressable>
            ))}
          </View>
        </View>

        <Pressable onPress={() => router.push({ pathname: '/explore', params: { tab: 'offers' } })} accessibilityRole="button" accessibilityLabel={t('offers')}
          style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: '#FFF8EA', borderRadius: R.card, borderWidth: 1, borderColor: '#F3E2B8', padding: 14, opacity: pressed ? 0.85 : 1 })}>
          <IconDot name="tag" fg={C.goldDeep} bg="#FCEFD0" size={42} />
          <View style={{ flex: 1 }}>
            <Text style={{ fontWeight: '700', fontSize: F.body, color: C.text }}>{t('offers')}</Text>
            <Text style={{ fontSize: F.tiny, color: C.sub }}>Verified deals this week</Text>
          </View>
          <Icon name="send" size={16} color={C.goldDeep} />
        </Pressable>

        <View style={{ gap: 10 }}>
          <Text style={{ fontSize: F.h3, fontWeight: '700', color: C.text }}>Try asking Wayla</Text>
          <View style={{ gap: 8 }}>
            {IDEAS.map((x) => (
              <Pressable key={x.q} onPress={() => ask(x.q)} accessibilityRole="button" accessibilityLabel={x.q}
                style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: pressed ? C.brandSoft : C.card, borderRadius: 16, borderWidth: 1, borderColor: C.line, paddingVertical: 12, paddingHorizontal: 14 })}>
                <Text style={{ fontSize: 18 }}>{x.e}</Text>
                <Text style={{ flex: 1, fontSize: F.small, color: C.text }}>{x.q}</Text>
                <Text style={{ color: C.faint, fontSize: 18 }}>›</Text>
              </Pressable>
            ))}
          </View>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}
