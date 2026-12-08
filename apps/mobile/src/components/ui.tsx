import React from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View, type TextStyle, type ViewStyle } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { C, F, R, shadow } from '@/lib/theme';
import { Icon } from './Icon';
import { PressableScale } from './Motion';

export function Screen({ children, scroll = true, pad = true, bottomNav = true }: { children: React.ReactNode; scroll?: boolean; pad?: boolean; bottomNav?: boolean }) {
  const inner = <View style={{ padding: pad ? 18 : 0, paddingBottom: bottomNav ? 110 : 24, gap: 14 }}>{children}</View>;
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: C.bg }} edges={['top']}>
      {scroll ? <ScrollView keyboardShouldPersistTaps="handled">{inner}</ScrollView> : <View style={{ flex: 1 }}>{children}</View>}
    </SafeAreaView>
  );
}

export function Card({ children, style }: { children: React.ReactNode; style?: ViewStyle }) {
  return <View style={[s.card, style]}>{children}</View>;
}

export function H({ children, size = 'h2', style }: { children: React.ReactNode; size?: 'h1' | 'h2' | 'h3'; style?: TextStyle }) {
  return <Text style={[{ fontSize: F[size], fontWeight: '700', color: C.text, letterSpacing: -0.2 }, style]}>{children}</Text>;
}
export function P({ children, sub, small, style, numberOfLines }: { children: React.ReactNode; sub?: boolean; small?: boolean; style?: TextStyle; numberOfLines?: number }) {
  return <Text numberOfLines={numberOfLines} style={[{ fontSize: small ? F.small : F.body, color: sub ? C.sub : C.text, lineHeight: (small ? F.small : F.body) * 1.4 }, style]}>{children}</Text>;
}

export function Btn({ title, onPress, kind = 'primary', icon, loading, disabled, style }: { title: string; onPress: () => void; kind?: 'primary' | 'ghost' | 'soft' | 'danger'; icon?: string; loading?: boolean; disabled?: boolean; style?: ViewStyle }) {
  const bg = kind === 'primary' ? C.brand : kind === 'soft' ? C.plainBg : kind === 'danger' ? C.badBg : 'transparent';
  const fg = kind === 'primary' ? '#fff' : kind === 'danger' ? C.bad : C.text;
  return (
    <PressableScale accessibilityRole="button" accessibilityLabel={title} onPress={onPress} disabled={disabled || loading}
      style={({ pressed }) => [{ minHeight: 48, borderRadius: R.btn, backgroundColor: bg, borderWidth: kind === 'ghost' ? 1 : 0, borderColor: C.line2, paddingHorizontal: 18, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, opacity: pressed || disabled ? 0.7 : 1 }, style]}>
      {loading ? <ActivityIndicator color={fg} /> : icon ? <Icon name={icon} color={fg} size={18} /> : null}
      <Text style={{ color: fg, fontSize: F.body, fontWeight: '600' }}>{title}</Text>
    </PressableScale>
  );
}

export function Pill({ label, active, onPress, icon }: { label: string; active?: boolean; onPress?: () => void; icon?: string }) {
  return (
    <PressableScale accessibilityRole="button" accessibilityState={{ selected: !!active }} onPress={onPress}
      style={{ minHeight: 40, paddingHorizontal: 14, borderRadius: R.pill, borderWidth: 1, borderColor: active ? C.brand : C.line2, backgroundColor: active ? '#EAF1FD' : C.card, flexDirection: 'row', alignItems: 'center', gap: 6 }}>
      {icon ? <Icon name={icon} size={16} color={active ? C.brand : C.sub} /> : null}
      <Text style={{ color: active ? C.brand : C.text, fontWeight: active ? '600' : '400', fontSize: F.small }}>{label}</Text>
    </PressableScale>
  );
}

export const s = StyleSheet.create({
  card: { backgroundColor: C.card, borderRadius: R.card, borderWidth: 1, borderColor: C.line, padding: 16, gap: 10, ...shadow },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
});
