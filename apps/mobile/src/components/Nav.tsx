import React, { useEffect, useState } from 'react';
import { Keyboard, Pressable, Text, View } from 'react-native';
import { router, usePathname } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { C, shadow } from '@/lib/theme';
import { t } from '@/lib/i18n';
import { Icon } from './Icon';

const TABS = [
  { path: '/', icon: 'home', label: () => t('home') },
  { path: '/wayla', icon: 'chat', label: () => t('wayla') },
  { path: '/trip', icon: 'route', label: () => t('trip') },
  { path: '/explore', icon: 'compass', label: () => t('explore') },
  { path: '/profile', icon: 'user', label: () => t('me') },
] as const;

/** Floating icon nav: light, no native tab dependency */
export function Nav() {
  const path = usePathname();
  const insets = useSafeAreaInsets();
  const [kb, setKb] = useState(false);
  useEffect(() => {
    const a = Keyboard.addListener('keyboardDidShow', () => setKb(true));
    const b = Keyboard.addListener('keyboardDidHide', () => setKb(false));
    return () => { a.remove(); b.remove(); };
  }, []);
  // Hidden while typing so the chat box can sit right above the keyboard
  if (kb || !TABS.some((x) => x.path === path)) return null;
  return (
    <View style={{ position: 'absolute', left: 16, right: 16, bottom: Math.max(insets.bottom, 12), height: 64, borderRadius: 24, backgroundColor: C.card, borderWidth: 1, borderColor: C.line, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-around', ...shadow, shadowOpacity: 0.08 }}>
      {TABS.map((tab) => {
        const active = path === tab.path;
        return (
          <Pressable key={tab.path} accessibilityRole="tab" accessibilityState={{ selected: active }} accessibilityLabel={tab.label()} onPress={() => { if (!active) router.navigate(tab.path); }}
            style={{ minWidth: 56, minHeight: 48, alignItems: 'center', justifyContent: 'center', gap: 2 }}>
            <View style={{ paddingHorizontal: 14, paddingVertical: 4, borderRadius: 14, backgroundColor: active ? '#EAF1FD' : 'transparent' }}>
              <Icon name={tab.icon} size={22} color={active ? C.brand : C.sub} />
            </View>
            <Text style={{ fontSize: 10.5, color: active ? C.brand : C.faint, fontWeight: active ? '600' : '400' }}>{tab.label()}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}
