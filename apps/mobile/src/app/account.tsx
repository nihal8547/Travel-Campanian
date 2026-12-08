import React, { useState } from 'react';
import { Alert, KeyboardAvoidingView, Pressable, ScrollView, Text, TextInput, View, type TextInputProps } from 'react-native';
import { router } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import Animated, { FadeIn, FadeInDown, LinearTransition } from 'react-native-reanimated';
import Svg, { Circle, Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { useSession } from '@/lib/session';
import { AuthError, login, register, signOut } from '@/lib/auth';
import { call } from '@/lib/api';
import { C, F, R, shadow } from '@/lib/theme';
import { Btn, Card, H, P, Screen } from '@/components/ui';
import { Icon } from '@/components/Icon';
import { Mascot } from '@/components/Mascot';
import { Appear, Float, PressableScale, tap } from '@/components/Motion';

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const CODES = ['+974', '+91', '+92', '+880', '+977', '+63', '+94', '+20', '+971', '+966', '+44', '+1'];

function Field({ icon, label, error, right, prefix, ...rest }: TextInputProps & { icon: string; label: string; error?: string; right?: React.ReactNode; prefix?: React.ReactNode }) {
  const [focus, setFocus] = useState(false);
  return (
    <View style={{ gap: 6 }}>
      <Text style={{ fontSize: F.small, fontWeight: '600', color: C.text }}>{label}</Text>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 52, borderRadius: R.btn, borderWidth: 1.5, borderColor: error ? C.bad : focus ? C.brand : C.line2, backgroundColor: focus ? '#FBFCFF' : C.card, paddingHorizontal: 14 }}>
        <Icon name={icon} size={18} color={error ? C.bad : focus ? C.brand : C.faint} />
        {prefix}
        <TextInput {...rest} onFocus={(e) => { setFocus(true); rest.onFocus?.(e); }} onBlur={(e) => { setFocus(false); rest.onBlur?.(e); }}
          placeholderTextColor={C.faint} style={{ flex: 1, fontSize: F.body, color: C.text, paddingVertical: 12 }} accessibilityLabel={label} />
        {right}
      </View>
      {error ? <Animated.Text entering={FadeIn} style={{ fontSize: F.tiny, color: C.bad }}>{error}</Animated.Text> : null}
    </View>
  );
}

function strength(pw: string) {
  let n = 0;
  if (pw.length >= 8) n++;
  if (pw.length >= 12) n++;
  if (/[A-Z]/.test(pw) && /[a-z]/.test(pw)) n++;
  if (/\d/.test(pw)) n++;
  if (/[^A-Za-z0-9]/.test(pw)) n++;
  return pw.length < 8 ? { n: 1, label: 'Too short', color: C.bad } : n <= 2 ? { n: 2, label: 'Okay', color: C.warn } : n <= 3 ? { n: 3, label: 'Good', color: C.good } : { n: 4, label: 'Strong', color: C.good };
}

function Header({ mode }: { mode: 'create' | 'signin' }) {
  return (
    <View style={{ borderRadius: 26, overflow: 'hidden', ...shadow, shadowOpacity: 0.12 }}>
      <Svg style={{ position: 'absolute', width: '100%', height: '100%' }}>
        <Defs><LinearGradient id="ga" x1="0" y1="0" x2="1" y2="1"><Stop offset="0" stopColor="#3B7BF0" /><Stop offset="1" stopColor={C.brandDark} /></LinearGradient></Defs>
        <Rect width="100%" height="100%" fill="url(#ga)" />
        <Circle cx="92%" cy="10%" r="80" fill="#fff" opacity={0.08} />
      </Svg>
      <View style={{ padding: 20, flexDirection: 'row', alignItems: 'center', gap: 14 }}>
        <Float><Mascot size={58} /></Float>
        <View style={{ flex: 1, gap: 4 }}>
          <Text style={{ color: '#fff', fontSize: 22, fontWeight: '700' }}>{mode === 'create' ? 'Create your account' : 'Welcome back 👋'}</Text>
          <Text style={{ color: '#D6E3FF', fontSize: F.small, lineHeight: 18 }}>{mode === 'create' ? 'Keep your plans, chats and alerts safe, and chat with Wayla without limits.' : 'Sign in with your email or mobile number.'}</Text>
        </View>
      </View>
    </View>
  );
}

export default function Account() {
  const { profile, reload } = useSession();
  const [mode, setMode] = useState<'create' | 'signin'>('create');
  const [name, setName] = useState('');
  const [cc, setCc] = useState('+974');
  const [pickCc, setPickCc] = useState(false);
  const [mobile, setMobile] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  const [newPassword, setNewPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [tried, setTried] = useState(false);
  const [serverError, setServerError] = useState<string>();

  if (!profile) return null;

  if (!profile.is_anonymous) {
    const run = async (fn: () => Promise<unknown>, done: string) => {
      setBusy(true);
      try { await fn(); Alert.alert('Wayla', done); router.back(); } catch (e) { Alert.alert('Wayla', e instanceof Error ? e.message : 'Something went wrong'); } finally { setBusy(false); }
    };
    return (
      <Screen bottomNav={false}>
        <H size="h1">Account</H>
        <Appear i={0}><Card style={{ gap: 12 }}>
          {[['user', profile.display_name || 'No name'], ['phone', profile.phone || 'No mobile'], ['mail', profile.email || '']].map(([ic, v]) => (
            <View key={ic} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <View style={{ width: 34, height: 34, borderRadius: 17, backgroundColor: C.brandSoft, alignItems: 'center', justifyContent: 'center' }}><Icon name={ic} size={17} color={C.brand} /></View>
              <Text style={{ fontSize: F.body, color: C.text }}>{v}</Text>
            </View>
          ))}
        </Card></Appear>
        <Appear i={1}><Card>
          <H size="h3">Change password</H>
          <Field icon="lock" label="Current password" secureTextEntry value={password} onChangeText={setPassword} autoComplete="current-password" />
          <Field icon="lock" label="New password" placeholder="8+ characters" secureTextEntry value={newPassword} onChangeText={setNewPassword} autoComplete="new-password" />
          <Btn title="Change password" loading={busy} disabled={!password || newPassword.length < 8}
            onPress={() => run(async () => { await call('/auth/change-password', { body: { oldPassword: password, newPassword } }); await signOut(); await login(profile.email!, newPassword); }, 'Password changed. Other devices were signed out.')} />
        </Card></Appear>
        <Btn title="Sign out of this phone" kind="ghost" onPress={() => Alert.alert('Sign out?', 'Your plans stay saved in your account.', [
          { text: 'Cancel', style: 'cancel' }, { text: 'Sign out', onPress: async () => { await signOut(); router.replace('/'); } },
        ])} />
      </Screen>
    );
  }

  const digits = mobile.replace(/\D/g, '');
  const errs = mode === 'create' ? {
    name: name.trim().length < 2 ? 'Please enter your name' : undefined,
    mobile: digits.length < 7 || digits.length > 12 ? 'Enter a valid mobile number' : undefined,
    email: !EMAIL.test(email.trim()) ? 'Enter a valid email' : undefined,
    password: password.length < 8 ? 'At least 8 characters' : undefined,
  } : {
    email: email.trim().length < 3 ? 'Enter your email or mobile' : undefined,
    password: !password ? 'Enter your password' : undefined,
  } as Record<string, string | undefined>;
  const valid = Object.values(errs).every((x) => !x);
  const show_ = (k: keyof typeof errs) => (tried ? errs[k] : undefined);
  const st = strength(password);

  const submit = async () => {
    setTried(true); setServerError(undefined);
    if (!valid) { tap(); return; }
    setBusy(true);
    try {
      if (mode === 'create') await register({ name: name.trim(), phone: `${cc}${digits}`, email: email.trim(), password });
      else await login(email.trim(), password);
      await reload().catch(() => {});
      Alert.alert('Wayla', mode === 'create' ? `Welcome, ${name.trim().split(' ')[0]}! 🎉 Your account is ready.` : 'Welcome back! 👋');
      router.back();
    } catch (e) {
      setServerError(e instanceof AuthError || e instanceof Error ? e.message : 'Something went wrong');
    } finally { setBusy(false); }
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: C.bg }} edges={['top']}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
        <ScrollView contentContainerStyle={{ padding: 18, gap: 16, paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
          <Appear i={0}><Header mode={mode} /></Appear>

          <Appear i={1}>
            <View style={{ flexDirection: 'row', backgroundColor: C.plainBg, borderRadius: 16, padding: 4 }}>
              {(['create', 'signin'] as const).map((m) => (
                <Pressable key={m} onPress={() => { tap(); setMode(m); setTried(false); setServerError(undefined); }} accessibilityRole="tab" accessibilityState={{ selected: mode === m }}
                  style={{ flex: 1, minHeight: 44, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: mode === m ? C.card : 'transparent', ...(mode === m ? shadow : {}) }}>
                  <Text style={{ fontWeight: '700', fontSize: F.small, color: mode === m ? C.brand : C.sub }}>{m === 'create' ? 'Sign up' : 'Sign in'}</Text>
                </Pressable>
              ))}
            </View>
          </Appear>

          <Animated.View layout={LinearTransition.springify().damping(18)} style={{ gap: 14 }}>
            {mode === 'create' ? (
              <Animated.View key="create" entering={FadeInDown.duration(300)} style={{ gap: 14 }}>
                <Field icon="user" label="Full name" placeholder="e.g. Nihal Babu" value={name} onChangeText={setName} autoComplete="name" textContentType="name" autoCapitalize="words" error={show_('name')} />
                <Field icon="phone" label="Mobile number" placeholder="5512 3456" value={mobile} onChangeText={setMobile} keyboardType="phone-pad" autoComplete="tel" textContentType="telephoneNumber" error={show_('mobile')}
                  prefix={<Pressable onPress={() => setPickCc(!pickCc)} hitSlop={8} accessibilityRole="button" accessibilityLabel="Country code"
                    style={{ flexDirection: 'row', alignItems: 'center', gap: 2, paddingRight: 8, borderRightWidth: 1, borderColor: C.line2 }}>
                    <Text style={{ fontSize: F.body, fontWeight: '600', color: C.text }}>{cc}</Text><Text style={{ color: C.faint }}>▾</Text>
                  </Pressable>} />
                {pickCc ? (
                  <Animated.View entering={FadeInDown.duration(200)} style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: -6 }}>
                    {CODES.map((c) => (
                      <PressableScale key={c} onPress={() => { setCc(c); setPickCc(false); }} style={{ paddingHorizontal: 12, minHeight: 36, justifyContent: 'center', borderRadius: 999, borderWidth: 1, borderColor: c === cc ? C.brand : C.line2, backgroundColor: c === cc ? C.brandSoft : C.card }}>
                        <Text style={{ color: c === cc ? C.brand : C.text, fontWeight: '600', fontSize: F.small }}>{c}</Text>
                      </PressableScale>
                    ))}
                  </Animated.View>
                ) : null}
                <Field icon="mail" label="Email" placeholder="you@example.com" value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" autoComplete="email" textContentType="emailAddress" error={show_('email')} />
              </Animated.View>
            ) : (
              <Animated.View key="signin" entering={FadeInDown.duration(300)}>
                <Field icon="user" label="Email or mobile" placeholder="you@example.com or 5512 3456" value={email} onChangeText={setEmail} autoCapitalize="none" autoComplete="username" error={show_('email')} />
              </Animated.View>
            )}

            <View style={{ gap: 8 }}>
              <Field icon="lock" label="Password" placeholder={mode === 'create' ? '8+ characters' : 'Your password'} value={password} onChangeText={setPassword} secureTextEntry={!show}
                autoComplete={mode === 'create' ? 'new-password' : 'current-password'} error={show_('password')}
                right={<Pressable onPress={() => setShow(!show)} hitSlop={10} accessibilityRole="button" accessibilityLabel={show ? 'Hide password' : 'Show password'}><Icon name={show ? 'eyeOff' : 'eye'} size={19} color={C.sub} /></Pressable>} />
              {mode === 'create' && password ? (
                <Animated.View entering={FadeIn} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <View style={{ flex: 1, flexDirection: 'row', gap: 4 }}>
                    {[1, 2, 3, 4].map((i) => <View key={i} style={{ flex: 1, height: 4, borderRadius: 2, backgroundColor: i <= st.n ? st.color : C.line2 }} />)}
                  </View>
                  <Text style={{ fontSize: F.tiny, color: st.color, fontWeight: '600' }}>{st.label}</Text>
                </Animated.View>
              ) : null}
            </View>

            {serverError ? (
              <Animated.View entering={FadeInDown} style={{ flexDirection: 'row', gap: 8, alignItems: 'center', backgroundColor: C.badBg, borderRadius: 12, padding: 12 }}>
                <Text>⚠️</Text><Text style={{ flex: 1, color: C.bad, fontSize: F.small }}>{serverError}</Text>
              </Animated.View>
            ) : null}

            <Btn title={mode === 'create' ? 'Create account' : 'Sign in'} icon={mode === 'create' ? 'sparkle' : 'user'} loading={busy} onPress={submit} />

            {mode === 'create' ? (
              <Text style={{ fontSize: F.tiny, color: C.sub, textAlign: 'center', lineHeight: 17 }}>
                Everything you did as a guest stays. By signing up you agree to our{' '}
                <Text onPress={() => router.push('/privacy')} style={{ color: C.brand, fontWeight: '600' }}>Privacy policy</Text>. We never share your number.
              </Text>
            ) : (
              <Text style={{ fontSize: F.tiny, color: C.sub, textAlign: 'center' }}>Guest data on this phone is not moved to the account you sign in to.</Text>
            )}
          </Animated.View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
