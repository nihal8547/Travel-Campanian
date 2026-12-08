import * as Notifications from 'expo-notifications';
import Constants from 'expo-constants';
import { Platform } from 'react-native';
import { supabase } from './supabase';

Notifications.setNotificationHandler({
  handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false }),
});

export async function setupChannels() {
  if (Platform.OS !== 'android') return;
  await Notifications.setNotificationChannelAsync('trip', { name: 'Trip updates', importance: Notifications.AndroidImportance.HIGH });
  await Notifications.setNotificationChannelAsync('alerts', { name: 'Fare alerts', importance: Notifications.AndroidImportance.DEFAULT });
  await Notifications.setNotificationChannelAsync('offers', { name: 'Weekend Drop and offers', importance: Notifications.AndroidImportance.LOW });
}

/** Asked only when the user turns on a feature that needs it (trip, fare alert, Weekend Drop). */
export async function registerPush(): Promise<boolean> {
  await setupChannels();
  const { granted } = await Notifications.requestPermissionsAsync();
  if (!granted) return false;
  const projectId = (Constants.expoConfig?.extra as { eas?: { projectId?: string } } | undefined)?.eas?.projectId;
  if (!projectId) return false;
  const { data: token } = await Notifications.getExpoPushTokenAsync({ projectId });
  const { data: s } = await supabase.auth.getSession();
  if (!s.session) return false;
  await supabase.from('push_tokens').upsert({ user_id: s.session.user.id, token, platform: Platform.OS === 'ios' ? 'ios' : 'android', updated_at: new Date().toISOString() });
  return true;
}
