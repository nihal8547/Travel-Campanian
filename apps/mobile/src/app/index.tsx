import React from 'react';
import { Pressable, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Screen, Card, H, P, s } from '@/components/ui';
import { IconDot, Icon } from '@/components/Icon';
import { Mascot } from '@/components/Mascot';
import { C, F, shadow } from '@/lib/theme';
import { t } from '@/lib/i18n';

const ask = (q: string) => router.push({ pathname: '/wayla', params: { q } });

const TILES = [
  { icon: 'pin', fg: C.maroon, bg: '#F8EEF1', title: () => t('hereNow'), sub: () => t('hereNowSub'), go: () => ask("I'm here now, what's good around me for the next 2 hours?") },
  { icon: 'cal', fg: C.good, bg: C.goodBg, title: () => t('planWeekend'), sub: () => 'Beach, food, family, budget', go: () => ask('Help me plan this weekend') },
  { icon: 'sparkle', fg: C.goldDeep, bg: '#FBF3E0', title: () => t('events'), sub: () => 'Fireworks, concerts, festivals', go: () => router.push('/explore') },
  { icon: 'plane', fg: '#1F5FA8', bg: '#E7F1FB', title: () => t('flightsHome'), sub: () => 'Cheapest fares from Doha', go: () => router.push('/flights') },
  { icon: 'tag', fg: C.warn, bg: C.warnBg, title: () => t('offers'), sub: () => 'Verified deals this week', go: () => router.push({ pathname: '/explore', params: { tab: 'offers' } }) },
];

export default function Home() {
  return (
    <Screen>
      <View style={[s.row, { justifyContent: 'space-between' }]}>
        <View>
          <P sub small>{t('hello')} 👋</P>
          <H size="h1">Where to today?</H>
        </View>
        <Mascot size={44} />
      </View>
      <Pressable onPress={() => router.push('/wayla')} accessibilityRole="search" accessibilityLabel={t('askWayla')}
        style={{ minHeight: 56, borderRadius: 18, backgroundColor: C.card, borderWidth: 1, borderColor: C.line, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 14, gap: 10, ...shadow }}>
        <Mascot size={26} />
        <Text style={{ flex: 1, color: C.faint, fontSize: F.body }}>{t('askWayla')}</Text>
        <Icon name="mic" color={C.sub} />
      </Pressable>
      <View style={{ gap: 10 }}>
        {TILES.map((x) => (
          <Pressable key={x.icon} onPress={x.go} accessibilityRole="button" accessibilityLabel={x.title()}>
            <Card style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 14 }}>
              <IconDot name={x.icon} fg={x.fg} bg={x.bg} size={42} />
              <View style={{ flex: 1 }}>
                <Text style={{ fontWeight: '700', fontSize: F.h3, color: C.text }}>{x.title()}</Text>
                <P small sub>{x.sub()}</P>
              </View>
              <Text style={{ color: C.faint, fontSize: 20 }}>›</Text>
            </Card>
          </Pressable>
        ))}
      </View>
    </Screen>
  );
}
