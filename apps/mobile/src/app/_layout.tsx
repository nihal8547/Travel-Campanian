import '@/lib/location'; // registers the trip background task at startup
import React, { useEffect } from 'react';
import { ActivityIndicator, BackHandler, View } from 'react-native';
import { Stack, router, usePathname } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import * as SplashScreen from 'expo-splash-screen';
import * as Notifications from 'expo-notifications';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { SessionProvider, useSession } from '@/lib/session';
import { setupChannels } from '@/lib/push';
import { C } from '@/lib/theme';
import { Nav } from '@/components/Nav';
import { useLiveLocationLifecycle } from '@/lib/liveLocation';

SplashScreen.preventAutoHideAsync().catch(() => {});

function Gate() {
  const { ready, onboarded } = useSession();
  const path = usePathname();
  useLiveLocationLifecycle();
  useEffect(() => {
    if (!ready) return;
    SplashScreen.hideAsync().catch(() => {});
    if (!onboarded && !['/onboarding', '/location', '/privacy', '/account'].includes(path)) router.replace('/onboarding');
  }, [ready, onboarded, path]);
  // Android back: go to the previous screen; from another tab go Home; only Home closes the app.
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (router.canGoBack()) { router.back(); return true; }
      if (path !== '/' && onboarded) { router.replace('/'); return true; }
      return false;
    });
    return () => sub.remove();
  }, [path, onboarded]);
  useEffect(() => {
    setupChannels().catch(() => {});
    const sub = Notifications.addNotificationResponseReceivedListener((r) => {
      const url = r.notification.request.content.data?.url;
      if (typeof url === 'string' && url.startsWith('/')) router.push(url as never);
    });
    return () => sub.remove();
  }, []);
  if (!ready) return <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: C.bg }}><ActivityIndicator color={C.brand} /></View>;
  return (
    <>
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: C.bg }, animation: 'slide_from_right', animationDuration: 260 }}>
        {['index', 'wayla', 'trip', 'explore', 'profile'].map((n) => <Stack.Screen key={n} name={n} options={{ animation: 'fade', animationDuration: 180 }} />)}
      </Stack>
      <Nav />
    </>
  );
}

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <SessionProvider>
        <StatusBar style="dark" />
        <Gate />
      </SessionProvider>
    </SafeAreaProvider>
  );
}
