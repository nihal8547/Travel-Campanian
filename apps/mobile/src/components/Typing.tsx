import React, { useEffect, useRef } from 'react';
import { Animated, Text, View } from 'react-native';
import { C, F } from '@/lib/theme';
import { Mascot } from './Mascot';

/** "Wayla is typing…" bubble with three bouncing dots */
export function Typing({ label }: { label: string }) {
  const dots = useRef([0, 1, 2].map(() => new Animated.Value(0))).current;
  useEffect(() => {
    const loops = dots.map((v, i) => Animated.loop(Animated.sequence([
      Animated.delay(i * 160),
      Animated.timing(v, { toValue: 1, duration: 300, useNativeDriver: true }),
      Animated.timing(v, { toValue: 0, duration: 300, useNativeDriver: true }),
      Animated.delay((2 - i) * 160 + 200),
    ])));
    loops.forEach((l) => l.start());
    return () => loops.forEach((l) => l.stop());
  }, [dots]);
  return (
    <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 8 }} accessibilityLiveRegion="polite" accessibilityLabel={label}>
      <Mascot size={26} />
      <View style={{ gap: 4 }}>
        <View style={{ flexDirection: 'row', gap: 5, backgroundColor: C.card, borderWidth: 1, borderColor: C.line, borderRadius: 18, borderBottomLeftRadius: 6, paddingHorizontal: 14, paddingVertical: 13 }}>
          {dots.map((v, i) => (
            <Animated.View key={i} style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: C.brand, opacity: v.interpolate({ inputRange: [0, 1], outputRange: [0.35, 1] }), transform: [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [0, -4] }) }] }} />
          ))}
        </View>
        <Text style={{ fontSize: F.tiny, color: C.faint }}>{label}</Text>
      </View>
    </View>
  );
}
