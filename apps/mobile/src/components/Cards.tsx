import React, { useEffect, useMemo, useRef } from 'react';
import { Animated, Easing, Image, Linking, Pressable, ScrollView, Text, View } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';
import { router } from 'expo-router';
import { C, F, tone } from '@/lib/theme';
import { t } from '@/lib/i18n';
import type { Card, Check } from '@/lib/api';
import { Icon, IconDot } from './Icon';
import { Card as Box, P, s } from './ui';

const KIND: Record<Check['kind'], string> = { verified: 'verified', live: 'live', forecast: 'forecast', estimate: 'estimate' };

export function CheckRow({ c }: { c: Check }) {
  const tn = tone(c.status);
  return (
    <View style={[s.row, { alignItems: 'flex-start' }]}>
      <IconDot name={c.icon} fg={tn.fg} bg={tn.bg} />
      <View style={{ flex: 1 }}>
        <Text style={{ fontSize: F.tiny, color: C.faint }}>{c.label}</Text>
        <Text style={{ fontSize: 13.5, fontWeight: '600', color: tn.fg }}>{c.value}</Text>
        {c.note ? <Text style={{ fontSize: F.tiny, color: C.sub }}>{c.note}{c.note.includes(KIND[c.kind]) ? '' : ` · ${KIND[c.kind]}`}</Text> : <Text style={{ fontSize: F.tiny, color: C.sub }}>{KIND[c.kind]}</Text>}
      </View>
    </View>
  );
}

export function ChecksCard({ card }: { card: Extract<Card, { type: 'checks' }> }) {
  return (
    <Box>
      <Text numberOfLines={2} style={{ fontWeight: '700', fontSize: F.h3, color: C.text }}>{card.title}</Text>
      {card.rows.map((r) => <CheckRow key={r.key} c={r} />)}
      {card.actions?.length ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {card.actions.map((a) => (
            <Pressable key={a.url} onPress={() => Linking.openURL(a.url)} accessibilityRole="link" style={{ minHeight: 40, paddingHorizontal: 12, borderRadius: 12, backgroundColor: C.plainBg, justifyContent: 'center' }}>
              <Text style={{ color: C.brand, fontWeight: '600', fontSize: F.small }}>{a.label} ↗</Text>
            </Pressable>
          ))}
        </View>
      ) : null}
      <Text style={{ fontSize: F.tiny, color: C.faint }}>{card.source}</Text>
    </Box>
  );
}

export function PlaceTiles({ card }: { card: Extract<Card, { type: 'places' }> }) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10 }}>
      {card.items.map((p) => (
        <Pressable key={p.placeId} onPress={() => router.push(`/place/${encodeURIComponent(p.placeId)}`)} accessibilityRole="button" accessibilityLabel={p.name}
          style={{ width: 150, height: 120, borderRadius: 18, overflow: 'hidden', backgroundColor: C.brand }}>
          {p.photoUrl ? <Image source={{ uri: p.photoUrl }} style={{ position: 'absolute', width: '100%', height: '100%' }} /> : null}
          <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0, padding: 10, backgroundColor: 'rgba(0,0,0,0.38)' }}>
            <Text numberOfLines={1} style={{ color: '#fff', fontWeight: '700', fontSize: 13.5 }}>{p.name}</Text>
            <Text numberOfLines={1} style={{ color: '#fff', fontSize: 11 }}>{p.category}{p.costQarPp ? ` · ~QAR ${p.costQarPp}` : ''}</Text>
          </View>
          {p.rating ? (
            <View style={{ position: 'absolute', top: 8, right: 8, backgroundColor: '#fff', borderRadius: 10, paddingHorizontal: 6, paddingVertical: 2, flexDirection: 'row', alignItems: 'center', gap: 2 }}>
              <Icon name="star" size={11} color={C.goldDeep} /><Text style={{ fontSize: 11, fontWeight: '700' }}>{p.rating.toFixed(1)}</Text>
            </View>
          ) : null}
        </Pressable>
      ))}
    </ScrollView>
  );
}

const AnimatedPath = Animated.createAnimatedComponent(Path);

/** Light animated mini route map (SVG polyline, no map SDK) */
export function MiniMap({ card }: { card: Extract<Card, { type: 'map' }> }) {
  const W = 300, H = 130, pad = 14;
  const d = useMemo(() => {
    const lats = card.points.map((p) => p.lat), lngs = card.points.map((p) => p.lng);
    const [minLa, maxLa, minLo, maxLo] = [Math.min(...lats), Math.max(...lats), Math.min(...lngs), Math.max(...lngs)];
    const sc = Math.min((W - 2 * pad) / Math.max(maxLo - minLo, 1e-4), (H - 2 * pad) / Math.max(maxLa - minLa, 1e-4));
    const xy = card.points.map((p) => [pad + (p.lng - minLo) * sc, H - pad - (p.lat - minLa) * sc] as const);
    return { path: xy.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)}`).join(' '), a: xy[0], b: xy[xy.length - 1] };
  }, [card.points]);
  const prog = useRef(new Animated.Value(600)).current;
  useEffect(() => { Animated.timing(prog, { toValue: 0, duration: 1400, easing: Easing.out(Easing.cubic), useNativeDriver: false }).start(); }, [prog]);
  const col = card.traffic === 'heavy' ? C.bad : card.traffic === 'moderate' ? C.warn : C.good;
  return (
    <Box style={{ padding: 12 }}>
      <View style={{ height: H, borderRadius: 14, backgroundColor: '#EEF2F8', overflow: 'hidden' }}>
        <Svg width="100%" height={H} viewBox={`0 0 ${W} ${H}`}>
          <Path d={d.path} stroke="#fff" strokeWidth={7} fill="none" strokeLinecap="round" strokeLinejoin="round" />
          <AnimatedPath d={d.path} stroke={col} strokeWidth={4} fill="none" strokeLinecap="round" strokeLinejoin="round" strokeDasharray="600" strokeDashoffset={prog as unknown as number} />
          <Circle cx={d.a[0]} cy={d.a[1]} r={6} fill="#fff" stroke={C.text} strokeWidth={2} />
          <Circle cx={d.b[0]} cy={d.b[1]} r={7} fill={C.brand} />
        </Svg>
      </View>
      <View style={[s.row, { justifyContent: 'space-between', alignItems: 'flex-start' }]}>
        <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 6, minWidth: 0 }}>
          <Icon name="pin" size={15} color={C.brand} />
          <Text numberOfLines={2} style={{ flex: 1, fontSize: F.small, color: C.text, lineHeight: 18 }}>{card.from} → <Text style={{ fontWeight: '700' }}>{card.to}</Text></Text>
        </View>
        <View style={[s.row, { flexShrink: 0, gap: 6 }]}>
          <Icon name="clock" size={16} color={col} /><Text style={{ fontWeight: '700', color: col }}>{card.minutes} min</Text>
          <Text style={{ color: C.sub, fontSize: F.small }}>{card.km} km</Text>
        </View>
      </View>
      <Text numberOfLines={2} style={{ fontSize: F.tiny, color: C.faint }}>Traffic: {card.traffic} · {card.live === false ? 'usual for this time (estimate)' : 'live · Google Maps'}</Text>
    </Box>
  );
}

export function PlanCard({ card, onApprove, approving }: { card: Extract<Card, { type: 'plan' }>; onApprove: () => void; approving?: boolean }) {
  const ok = card.status === 'verified';
  return (
    <Box style={{ borderColor: ok ? '#CFE6DD' : C.line }}>
      <View style={s.row}>
        <IconDot name={ok ? 'check' : 'flag'} fg={ok ? C.good : C.warn} bg={ok ? C.goodBg : C.warnBg} />
        <View style={{ flex: 1 }}>
          <Text style={{ fontWeight: '700', fontSize: F.h3 }}>{ok ? t('planReady') : t('needsReview')}</Text>
          <Text numberOfLines={2} style={{ fontSize: F.tiny, color: C.sub }}>{card.title} · checked {card.rounds}× live</Text>
        </View>
      </View>
      {card.stops.map((st, i) => (
        <View key={i} style={[s.row, { paddingVertical: 2 }]}>
          <Text style={{ width: 64, color: C.sub, fontSize: F.small }}>{st.time}</Text>
          <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: C.brand }} />
          <Text numberOfLines={2} style={{ flex: 1, fontWeight: '600' }}>{st.name}</Text>
        </View>
      ))}
      {card.summary.map((c) => <CheckRow key={c.key} c={c} />)}
      {card.fixes.length ? <P small sub>Wayla fixed: {card.fixes.join('; ')}</P> : null}
      {card.issues.length ? <P small style={{ color: C.warn }}>{card.issues.join('; ')}</P> : null}
      <Pressable onPress={onApprove} disabled={approving} accessibilityRole="button" style={{ minHeight: 46, borderRadius: 14, backgroundColor: C.brand, alignItems: 'center', justifyContent: 'center', opacity: approving ? 0.6 : 1 }}>
        <Text style={{ color: '#fff', fontWeight: '700' }}>{ok ? t('approve') : t('reverify')}</Text>
      </Pressable>
    </Box>
  );
}
