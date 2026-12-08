import React, { useState } from 'react';
import { Alert, TextInput, Text, View } from 'react-native';
import { router } from 'expo-router';
import { useSession } from '@/lib/session';
import { ApiError } from '@/lib/api';
import { C, F, R } from '@/lib/theme';
import { Btn, H, P, Screen } from '@/components/ui';
import { Icon } from '@/components/Icon';
import { Appear } from '@/components/Motion';

const input = { flex: 1, fontSize: F.body, color: C.text, paddingVertical: 12 } as const;
const wrap = { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 52, borderRadius: R.btn, borderWidth: 1.5, borderColor: C.line2, backgroundColor: C.card, paddingHorizontal: 14 } as const;

export default function EditProfile() {
  const { profile, update } = useSession();
  const [name, setName] = useState(profile?.display_name ?? '');
  const [phone, setPhone] = useState(profile?.phone ?? '');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string>();
  if (!profile) return null;

  const save = async () => {
    setErr(undefined);
    if (name.trim().length < 2) { setErr('Please enter your name'); return; }
    setBusy(true);
    try {
      await update({ display_name: name.trim(), phone: phone.trim() || null });
      Alert.alert('Wayla', 'Profile saved ✅');
      router.back();
    } catch (e) { setErr(e instanceof ApiError ? e.message : 'Could not save, please try again'); } finally { setBusy(false); }
  };

  return (
    <Screen bottomNav={false}>
      <Appear><H size="h1">Edit profile</H></Appear>
      <Appear i={1}><P sub small>Your name shows in the app. Your mobile is only used for your account and is never shared.</P></Appear>
      <Appear i={2} style={{ gap: 6 }}>
        <Text style={{ fontSize: F.small, fontWeight: '600', color: C.text }}>Full name</Text>
        <View style={wrap}><Icon name="user" size={18} color={C.faint} /><TextInput value={name} onChangeText={setName} style={input} autoCapitalize="words" autoComplete="name" accessibilityLabel="Full name" /></View>
      </Appear>
      <Appear i={3} style={{ gap: 6 }}>
        <Text style={{ fontSize: F.small, fontWeight: '600', color: C.text }}>Mobile number</Text>
        <View style={wrap}><Icon name="phone" size={18} color={C.faint} /><TextInput value={phone} onChangeText={setPhone} style={input} keyboardType="phone-pad" placeholder="+974 5512 3456" placeholderTextColor={C.faint} autoComplete="tel" accessibilityLabel="Mobile number" /></View>
      </Appear>
      <Appear i={4} style={{ gap: 6 }}>
        <Text style={{ fontSize: F.small, fontWeight: '600', color: C.text }}>Email</Text>
        <View style={[wrap, { backgroundColor: C.plainBg }]}><Icon name="mail" size={18} color={C.faint} /><Text style={{ flex: 1, color: C.sub }}>{profile.email}</Text></View>
      </Appear>
      {err ? <Text style={{ color: C.bad, fontSize: F.small }}>⚠️ {err}</Text> : null}
      <Btn title="Save" icon="check" loading={busy} onPress={save} />
    </Screen>
  );
}
