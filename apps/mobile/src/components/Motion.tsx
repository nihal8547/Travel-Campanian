// Shared motion: springy press feedback, staggered entrances, floating mascot. Reanimated runs these on the UI thread.
import React, { useEffect, useState } from 'react';
import { Platform, Pressable, type PressableProps, type StyleProp, type ViewStyle } from 'react-native';
import Animated, {
  Easing, FadeInDown, FadeInUp, ReduceMotion, useAnimatedStyle, useSharedValue, withRepeat, withSequence, withSpring, withTiming,
} from 'react-native-reanimated';
import * as Haptics from 'expo-haptics';

const APressable = Animated.createAnimatedComponent(Pressable);

export const tap = () => { if (Platform.OS !== 'web') Haptics.selectionAsync().catch(() => {}); };

type PS = Omit<PressableProps, 'style'> & { style?: StyleProp<ViewStyle> | ((s: { pressed: boolean }) => StyleProp<ViewStyle>); scaleTo?: number; haptic?: boolean };

/** Pressable that shrinks a little with a spring and gives a light tick. Drop-in for Pressable. */
export function PressableScale({ style, scaleTo = 0.96, haptic = true, onPressIn, onPressOut, onPress, children, ...rest }: PS) {
  const s = useSharedValue(1);
  const [pressed, setPressed] = useState(false);
  const a = useAnimatedStyle(() => ({ transform: [{ scale: s.value }] }));
  const resolved = typeof style === 'function' ? style({ pressed }) : style;
  return (
    <APressable
      {...rest}
      onPress={(e) => { if (haptic) tap(); onPress?.(e); }}
      onPressIn={(e) => { setPressed(true); s.value = withSpring(scaleTo, { damping: 18, stiffness: 420 }); onPressIn?.(e); }}
      onPressOut={(e) => { setPressed(false); s.value = withSpring(1, { damping: 12, stiffness: 260 }); onPressOut?.(e); }}
      style={[resolved, a]}
    >
      {children}
    </APressable>
  );
}

/** Fades + slides children up into place; `i` staggers lists. Respects the phone's "reduce motion" setting. */
export function Appear({ i = 0, children, style, from = 'down' }: { i?: number; children: React.ReactNode; style?: StyleProp<ViewStyle>; from?: 'down' | 'up' }) {
  const base = from === 'down' ? FadeInDown : FadeInUp;
  return (
    <Animated.View entering={base.delay(Math.min(i, 10) * 60).duration(420).springify().damping(16).reduceMotion(ReduceMotion.System)} style={style}>
      {children}
    </Animated.View>
  );
}

/** Gentle float + tilt loop, for the Wayla mascot. */
export function Float({ children, amp = 4 }: { children: React.ReactNode; amp?: number }) {
  const t = useSharedValue(0);
  useEffect(() => {
    t.value = withRepeat(withSequence(withTiming(1, { duration: 1600, easing: Easing.inOut(Easing.sin) }), withTiming(0, { duration: 1600, easing: Easing.inOut(Easing.sin) })), -1, false, undefined, ReduceMotion.System);
  }, [t]);
  const a = useAnimatedStyle(() => ({ transform: [{ translateY: -amp * t.value }, { rotate: `${(t.value - 0.5) * 8}deg` }] }));
  return <Animated.View style={a}>{children}</Animated.View>;
}
