import React, { useState } from 'react';
import { Alert, TextInput } from 'react-native';
import { router } from 'expo-router';
import { useSession } from '@/lib/session';
import { AuthError, login, register, signOut } from '@/lib/auth';
import { call } from '@/lib/api';
import { C, F, R } from '@/lib/theme';
import { Btn, Card, H, P, Screen } from '@/components/ui';

const input = { minHeight: 48, borderWidth: 1, borderColor: C.line2, borderRadius: R.btn, paddingHorizontal: 14, fontSize: F.body, color: C.text, backgroundColor: C.card } as const;

export default function Account() {
  const { profile } = useSession();
  const [mode, setMode] = useState<'create' | 'signin'>('create');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const run = async (fn: () => Promise<unknown>, done: string) => {
    setBusy(true);
    try { await fn(); Alert.alert('Wayla', done); router.back(); } catch (e) { Alert.alert('Wayla', e instanceof AuthError || e instanceof Error ? e.message : 'Something went wrong'); } finally { setBusy(false); }
  };
  if (!profile) return null;

  if (!profile.is_anonymous) {
    return (
      <Screen bottomNav={false}>
        <H size="h1">Account</H>
        <Card>
          <P>Signed in as <P style={{ fontWeight: '700' }}>{profile.email}</P></P>
        </Card>
        <Card>
          <H size="h3">Change password</H>
          <TextInput style={input} placeholder="Current password" secureTextEntry value={password} onChangeText={setPassword} autoComplete="current-password" />
          <TextInput style={input} placeholder="New password (8+ characters)" secureTextEntry value={newPassword} onChangeText={setNewPassword} autoComplete="new-password" />
          <Btn title="Change password" loading={busy} disabled={!password || newPassword.length < 8}
            onPress={() => run(async () => { await call('/auth/change-password', { body: { oldPassword: password, newPassword } }); await signOut(); await login(profile.email!, newPassword); }, 'Password changed. Other devices were signed out.')} />
        </Card>
        <Btn title="Sign out of this phone" kind="ghost" onPress={() => Alert.alert('Sign out?', 'Your plans stay saved in your account.', [
          { text: 'Cancel', style: 'cancel' }, { text: 'Sign out', onPress: async () => { await signOut(); router.replace('/'); } },
        ])} />
      </Screen>
    );
  }

  return (
    <Screen bottomNav={false}>
      <H size="h1">{mode === 'create' ? 'Add your email' : 'Sign in'}</H>
      <P sub>{mode === 'create' ? 'Optional. Keeps your plans, chats and alerts if you change phones. Everything you did as a guest stays.' : 'Sign in to an account you made before. Guest data on this phone is not moved.'}</P>
      <Card>
        <TextInput style={input} placeholder="Email" keyboardType="email-address" autoCapitalize="none" autoComplete="email" value={email} onChangeText={setEmail} />
        <TextInput style={input} placeholder={mode === 'create' ? 'Password (8+ characters)' : 'Password'} secureTextEntry value={password} onChangeText={setPassword} autoComplete={mode === 'create' ? 'new-password' : 'current-password'} />
        <Btn title={mode === 'create' ? 'Create account' : 'Sign in'} loading={busy} disabled={!email || password.length < (mode === 'create' ? 8 : 1)}
          onPress={() => (mode === 'create' ? run(() => register(email.trim(), password), 'Account created ✅') : run(() => login(email.trim(), password), 'Welcome back! 👋'))} />
      </Card>
      <Btn title={mode === 'create' ? 'I already have an account' : 'Create a new account instead'} kind="ghost" onPress={() => setMode(mode === 'create' ? 'signin' : 'create')} />
    </Screen>
  );
}
