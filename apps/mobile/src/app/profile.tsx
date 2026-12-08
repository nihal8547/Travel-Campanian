import React from 'react';
import { Alert, Linking, Pressable, Switch, Text, View } from 'react-native';
import { router } from 'expo-router';
import { useSession } from '@/lib/session';
import { api } from '@/lib/api';
import { registerPush } from '@/lib/push';
import { signOut } from '@/lib/auth';
import { APP_VERSION, DELETE_URL } from '@/lib/config';
import { t, type Locale } from '@/lib/i18n';
import { C, F } from '@/lib/theme';
import { Card, H, P, Pill, Screen, s } from '@/components/ui';
import { Icon } from '@/components/Icon';

function Row({ icon, label, onPress, danger }: { icon: string; label: string; onPress: () => void; danger?: boolean }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" style={[s.row, { minHeight: 48 }]}>
      <Icon name={icon} color={danger ? C.bad : C.text} />
      <Text style={{ flex: 1, fontSize: F.body, color: danger ? C.bad : C.text }}>{label}</Text>
      <Text style={{ color: C.faint }}>›</Text>
    </Pressable>
  );
}

export default function Profile() {
  const { profile, update } = useSession();
  if (!profile) return null;
  const toggle = async (key: 'weekend_drop' | 'fare_alerts_push', v: boolean) => {
    if (v && !(await registerPush())) { Alert.alert('Notifications are off', 'Turn on notifications for Wayla in your phone settings.'); return; }
    await update({ [key]: v });
  };
  const setLang = async (l: Locale) => {
    await update({ locale: l });
    if ((l === 'ar') !== (profile.locale === 'ar')) Alert.alert('Wayla', 'Close and reopen the app to switch the layout direction.');
  };
  const exportData = async () => {
    try { const d = await api.exportData(); Alert.alert(t('exportData'), `${JSON.stringify(d).length} bytes ready. We will email a copy if you add an email, or contact support.`); } catch { Alert.alert(t('error')); }
  };
  const del = () => Alert.alert(t('deleteAccount'), t('deleteConfirm'), [
    { text: t('cancel'), style: 'cancel' },
    { text: t('delete'), style: 'destructive', onPress: async () => { try { await api.deleteAccount(); await signOut(); router.replace('/onboarding'); } catch { Alert.alert(t('error')); } } },
  ]);
  return (
    <Screen>
      <H size="h1">{t('me')}</H>
      <Card>
        <Text style={{ fontWeight: '700' }}>{t('language')}</Text>
        <View style={[s.row, { flexWrap: 'wrap' }]}>
          {(['en', 'ar', 'ml'] as Locale[]).map((l) => <Pill key={l} label={l === 'en' ? 'English' : l === 'ar' ? 'العربية' : 'Manglish'} active={profile.locale === l} onPress={() => setLang(l)} />)}
        </View>
      </Card>
      <Card>
        <View style={[s.row, { justifyContent: 'space-between' }]}><P style={{ flex: 1 }}>{t('weekendDrop')}</P><Switch value={profile.weekend_drop} onValueChange={(v) => toggle('weekend_drop', v)} trackColor={{ true: C.brand }} /></View>
        <View style={[s.row, { justifyContent: 'space-between' }]}><P style={{ flex: 1 }}>{t('fareAlerts')}</P><Switch value={profile.fare_alerts_push} onValueChange={(v) => toggle('fare_alerts_push', v)} trackColor={{ true: C.brand }} /></View>
        <View style={[s.row, { justifyContent: 'space-between' }]}><P style={{ flex: 1 }}>AI assistant (Wayla)</P><Switch value={!!profile.ai_consent_at} onValueChange={(v) => update({ ai_consent_at: v ? new Date().toISOString() : null })} trackColor={{ true: C.brand }} /></View>
      </Card>
      <Card>
        <Text style={{ fontWeight: '700' }}>Account</Text>
        <P sub small>{profile.is_anonymous ? 'Guest account on this phone. Add an email to keep your plans if you change phones.' : `Signed in as ${profile.email}`}</P>
        <Row icon="user" label={profile.is_anonymous ? 'Add email / Sign in' : 'Account and password'} onPress={() => router.push('/account')} />
        <Row icon="route" label="My plans and chats" onPress={() => router.push('/history')} />
        <Row icon="bell" label="Notifications inbox" onPress={() => router.push('/inbox')} />
      </Card>
      <Card>
        <Row icon="pin" label="Location" onPress={() => router.push('/location')} />
        <Row icon="shield" label={t('privacy')} onPress={() => router.push('/privacy')} />
        <Row icon="download" label={t('exportData')} onPress={exportData} />
        <Row icon="trash" label={t('deleteAccount')} onPress={del} danger />
        <Row icon="globe" label="Delete account from the web" onPress={() => Linking.openURL(DELETE_URL)} />
      </Card>
      <P small sub style={{ textAlign: 'center' }}>{t('version')} {APP_VERSION}</P>
    </Screen>
  );
}
