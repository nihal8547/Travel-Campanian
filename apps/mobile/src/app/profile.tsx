import React, { useCallback, useState } from 'react';
import { Alert, Linking, ScrollView, Switch, Text, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Circle, Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { useSession } from '@/lib/session';
import { api } from '@/lib/api';
import { registerPush } from '@/lib/push';
import { signOut } from '@/lib/auth';
import { APP_VERSION, DELETE_URL } from '@/lib/config';
import { t, type Locale } from '@/lib/i18n';
import { C, F, R, shadow } from '@/lib/theme';
import { Pill } from '@/components/ui';
import { Icon } from '@/components/Icon';
import { Mascot } from '@/components/Mascot';
import { Appear, PressableScale } from '@/components/Motion';

const box = { backgroundColor: C.card, borderRadius: R.card, borderWidth: 1, borderColor: C.line, paddingHorizontal: 14, paddingVertical: 6, ...shadow } as const;

function Row({ icon, label, sub, onPress, danger, right }: { icon: string; label: string; sub?: string; onPress?: () => void; danger?: boolean; right?: React.ReactNode }) {
  return (
    <PressableScale onPress={onPress} disabled={!onPress} haptic={!!onPress} scaleTo={0.98} accessibilityRole="button" accessibilityLabel={label}
      style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 56 }}>
      <View style={{ width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: danger ? C.badBg : C.brandSoft }}>
        <Icon name={icon} size={18} color={danger ? C.bad : C.brand} />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={{ fontSize: F.body, color: danger ? C.bad : C.text, fontWeight: '500' }}>{label}</Text>
        {sub ? <Text numberOfLines={1} style={{ fontSize: F.tiny, color: C.sub }}>{sub}</Text> : null}
      </View>
      {right ?? (onPress ? <Text style={{ color: C.faint, fontSize: 18 }}>›</Text> : null)}
    </PressableScale>
  );
}

const Divider = () => <View style={{ height: 1, backgroundColor: C.line, marginLeft: 48 }} />;
const Title = ({ children }: { children: string }) => <Text style={{ fontSize: F.small, fontWeight: '700', color: C.sub, marginLeft: 4, textTransform: 'uppercase', letterSpacing: 0.6 }}>{children}</Text>;

export default function Profile() {
  const { profile, update } = useSession();
  const [counts, setCounts] = useState<{ plans: number; chats: number } | null>(null);
  useFocusEffect(useCallback(() => {
    Promise.all([api.plans().catch(() => []), api.chats().catch(() => [])]).then(([p, c]) => setCounts({ plans: p.length, chats: c.length }));
  }, []));
  if (!profile) return null;

  const guest = profile.is_anonymous;
  const name = profile.display_name || (guest ? 'Guest explorer' : profile.email?.split('@')[0] ?? 'You');
  const initials = name.split(' ').map((w) => w[0]).slice(0, 2).join('').toUpperCase();

  const toggle = async (key: 'weekend_drop', v: boolean) => {
    if (v && !(await registerPush())) { Alert.alert('Notifications are off', 'Turn on notifications for Wayla in your phone settings.'); return; }
    await update({ [key]: v });
  };
  const setLang = async (l: Locale) => {
    await update({ locale: l });
    if ((l === 'ar') !== (profile.locale === 'ar')) Alert.alert('Wayla', 'Close and reopen the app to switch the layout direction.');
  };
  const exportData = async () => {
    try { const d = await api.exportData(); Alert.alert(t('exportData'), `${JSON.stringify(d).length} bytes ready. Contact support to receive a copy.`); } catch { Alert.alert(t('error')); }
  };
  const del = () => Alert.alert(t('deleteAccount'), t('deleteConfirm'), [
    { text: t('cancel'), style: 'cancel' },
    { text: t('delete'), style: 'destructive', onPress: async () => { try { await api.deleteAccount(); await signOut(); router.replace('/onboarding'); } catch { Alert.alert(t('error')); } } },
  ]);
  const out = () => Alert.alert('Sign out?', 'Your plans stay saved in your account.', [
    { text: t('cancel'), style: 'cancel' }, { text: 'Sign out', onPress: async () => { await signOut(); router.replace('/'); } },
  ]);

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: C.bg }} edges={['top']}>
      <ScrollView contentContainerStyle={{ padding: 18, paddingBottom: 120, gap: 16 }}>
        <Appear i={0}>
          <View style={{ borderRadius: 26, overflow: 'hidden', ...shadow, shadowOpacity: 0.14 }}>
            <Svg style={{ position: 'absolute', width: '100%', height: '100%' }}>
              <Defs><LinearGradient id="gp" x1="0" y1="0" x2="1" y2="1"><Stop offset="0" stopColor="#3B7BF0" /><Stop offset="1" stopColor={C.brandDark} /></LinearGradient></Defs>
              <Rect width="100%" height="100%" fill="url(#gp)" />
              <Circle cx="90%" cy="0%" r="90" fill="#fff" opacity={0.08} />
            </Svg>
            <View style={{ padding: 18, gap: 16 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
                <View style={{ width: 66, height: 66, borderRadius: 33, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center', borderWidth: 3, borderColor: 'rgba(255,255,255,0.5)' }}>
                  {guest ? <Mascot size={46} /> : <Text style={{ fontSize: 24, fontWeight: '700', color: C.brand }}>{initials}</Text>}
                </View>
                <View style={{ flex: 1, gap: 3 }}>
                  <Text numberOfLines={1} style={{ color: '#fff', fontSize: 21, fontWeight: '700' }}>{name}</Text>
                  {profile.phone ? <Text style={{ color: '#D6E3FF', fontSize: F.small }}>📱 {profile.phone}</Text> : null}
                  {profile.email ? <Text numberOfLines={1} style={{ color: '#D6E3FF', fontSize: F.small }}>✉️ {profile.email}</Text> : null}
                  {guest ? <View style={{ alignSelf: 'flex-start', backgroundColor: 'rgba(255,255,255,0.18)', borderRadius: 8, paddingHorizontal: 8, paddingVertical: 2 }}><Text style={{ color: '#fff', fontSize: F.tiny, fontWeight: '700' }}>GUEST</Text></View> : null}
                </View>
              </View>
              <View style={{ flexDirection: 'row', gap: 10 }}>
                {[['Plans', counts?.plans], ['Chats', counts?.chats], ['Area', undefined]].map(([l, v]) => (
                  <View key={String(l)} style={{ flex: 1, backgroundColor: 'rgba(255,255,255,0.14)', borderRadius: 14, paddingVertical: 10, alignItems: 'center' }}>
                    <Text numberOfLines={1} style={{ color: '#fff', fontSize: l === 'Area' ? F.small : 18, fontWeight: '700', paddingHorizontal: 4 }}>{l === 'Area' ? (profile.home_area_name ?? 'Doha') : v ?? '–'}</Text>
                    <Text style={{ color: '#C9D8FA', fontSize: F.tiny }}>{String(l)}</Text>
                  </View>
                ))}
              </View>
              <PressableScale onPress={() => router.push(guest ? '/account' : '/edit-profile')} accessibilityRole="button"
                style={{ minHeight: 46, borderRadius: 14, backgroundColor: '#fff', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
                <Icon name={guest ? 'sparkle' : 'user'} size={18} color={C.brand} />
                <Text style={{ color: C.brand, fontWeight: '700', fontSize: F.body }}>{guest ? 'Sign up free: keep plans + unlimited Wayla' : 'Edit profile'}</Text>
              </PressableScale>
            </View>
          </View>
        </Appear>

        <Appear i={1} style={{ gap: 8 }}>
          <Title>My stuff</Title>
          <View style={box}>
            <Row icon="route" label="My plans and chats" sub="Reopen any plan or conversation" onPress={() => router.push('/history')} />
            <Divider />
            <Row icon="bell" label="Notifications" sub="Trip reminders and Weekend Drop" onPress={() => router.push('/inbox')} />
          </View>
        </Appear>

        <Appear i={2} style={{ gap: 8 }}>
          <Title>Preferences</Title>
          <View style={[box, { paddingVertical: 12, gap: 10 }]}>
            <Text style={{ fontWeight: '600', color: C.text }}>🌐 {t('language')}</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {(['en', 'ar', 'ml'] as Locale[]).map((l) => <Pill key={l} label={l === 'en' ? 'English' : l === 'ar' ? 'العربية' : 'Manglish'} active={profile.locale === l} onPress={() => setLang(l)} />)}
            </View>
          </View>
          <View style={box}>
            <Row icon="sparkle" label={t('weekendDrop')} right={<Switch value={profile.weekend_drop} onValueChange={(v) => toggle('weekend_drop', v)} trackColor={{ true: C.brand }} />} />
            <Divider />
            <Row icon="chat" label="Wayla AI assistant" sub="Your questions go to our AI provider" right={<Switch value={!!profile.ai_consent_at} onValueChange={(v) => update({ ai_consent_at: v ? new Date().toISOString() : null })} trackColor={{ true: C.brand }} />} />
            <Divider />
            <Row icon="pin" label="Location" sub="Live while the app is open, never in the background" onPress={() => router.push('/location')} />
          </View>
        </Appear>

        <Appear i={3} style={{ gap: 8 }}>
          <Title>Account and privacy</Title>
          <View style={box}>
            {guest ? <><Row icon="user" label="Sign in" sub="Already have an account?" onPress={() => router.push('/account')} /><Divider /></> : <><Row icon="lock" label="Password and security" onPress={() => router.push('/account')} /><Divider /></>}
            <Row icon="shield" label={t('privacy')} onPress={() => router.push('/privacy')} />
            <Divider />
            <Row icon="download" label={t('exportData')} onPress={exportData} />
            <Divider />
            <Row icon="globe" label="Delete account from the web" onPress={() => Linking.openURL(DELETE_URL)} />
            <Divider />
            <Row icon="trash" label={t('deleteAccount')} onPress={del} danger />
            {!guest ? <><Divider /><Row icon="undo" label="Sign out" onPress={out} danger /></> : null}
          </View>
        </Appear>

        <Text style={{ fontSize: F.tiny, color: C.faint, textAlign: 'center' }}>Wayla {t('version')} {APP_VERSION}</Text>
      </ScrollView>
    </SafeAreaView>
  );
}
