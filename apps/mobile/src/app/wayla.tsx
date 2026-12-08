import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, FlatList, Keyboard, KeyboardAvoidingView, Linking, Platform, Pressable, Text, TextInput, View } from 'react-native';
import { useLocalSearchParams, router } from 'expo-router';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { AudioModule, RecordingPresets, useAudioRecorder } from 'expo-audio';
import { api, ApiError, chatStream, type Card, type Reply } from '@/lib/api';
import { useSession } from '@/lib/session';
import { currentPos } from '@/lib/location';
import { toBase64 } from '@/lib/base64';
import { locale, t } from '@/lib/i18n';
import { C, F } from '@/lib/theme';
import { Icon } from '@/components/Icon';
import { Mascot } from '@/components/Mascot';
import { ChecksCard, MiniMap, PlaceTiles, PlanCard } from '@/components/Cards';
import { SearchSuggestions } from '@/components/SearchSuggestions';
import { Btn, H, P } from '@/components/ui';
import { RichText } from '@/components/RichText';
import { Typing } from '@/components/Typing';
import { Appear, Float, PressableScale } from '@/components/Motion';
import Animated, { FadeIn, FadeInDown, ZoomIn } from 'react-native-reanimated';

type Msg = { id: string; who: 'user' | 'bot'; text: string; reply?: Reply; messageId?: string; login?: boolean; live?: boolean; status?: string; steps?: string[]; liveCards?: Card[] };

export default function Wayla() {
  const { q, session: openSession } = useLocalSearchParams<{ q?: string; session?: string }>();
  const { profile, update } = useSession();
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [rec, setRec] = useState(false);
  const [approving, setApproving] = useState<string>();
  const session = useRef<string | undefined>(undefined);
  const list = useRef<FlatList<Msg>>(null);
  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const consented = !!profile?.ai_consent_at;
  const insets = useSafeAreaInsets();
  const [kb, setKb] = useState(false);
  useEffect(() => {
    const a = Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow', () => setKb(true));
    const b = Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide', () => setKb(false));
    return () => { a.remove(); b.remove(); };
  }, []);

  const send = useCallback(async (text: string) => {
    const m = text.trim();
    if (!m || busy) return;
    setDraft('');
    setMsgs((x) => [...x, { id: `u${Date.now()}`, who: 'user', text: m }]);
    setBusy(true);
    // Live bot bubble that fills in as the server streams status lines, cards and text
    const botId = `b${Date.now()}`;
    setMsgs((x) => [...x, { id: botId, who: 'bot', text: '', live: true, status: '✨ Reading your question', steps: [], liveCards: [] }]);
    const patch = (f: (b: Msg) => Msg) => setMsgs((x) => x.map((mm) => (mm.id === botId ? f(mm) : mm)));
    try {
      const pos = await currentPos();
      const r = await chatStream({ sessionId: session.current, message: m, location: pos ? { lat: pos.lat, lng: pos.lng } : undefined, locale: locale() }, (e) => {
        if (e.type === 'session') session.current = e.sessionId;
        else if (e.type === 'status') patch((b) => ({ ...b, status: e.text, steps: b.status && b.status !== e.text && !b.status.startsWith('✨') && !b.status.startsWith('✍️') ? [...(b.steps ?? []), b.status] : b.steps }));
        else if (e.type === 'card') patch((b) => ({ ...b, liveCards: [...(b.liveCards ?? []), e.card] }));
        else if (e.type === 'delta') patch((b) => ({ ...b, text: b.text + e.text }));
        else if (e.type === 'reset') patch((b) => ({ ...b, text: '' }));
      });
      session.current = r.sessionId;
      patch((b) => ({ ...b, live: false, text: r.reply.text, reply: r.reply, messageId: r.messageId }));
    } catch (e) {
      const code = e instanceof ApiError ? e.code : '';
      setMsgs((x) => x.filter((mm) => mm.id !== botId));
      if (code === 'login_required') {
        Keyboard.dismiss();
        setMsgs((x) => [...x, { id: `e${Date.now()}`, who: 'bot', login: true, text: "You've used your 2 free questions 🎉 Sign in or create a free account to keep chatting with me." }]);
      } else setMsgs((x) => [...x, { id: `e${Date.now()}`, who: 'bot', text: code === 'rate_limited' ? 'Phew, lots of questions! Give me a few minutes 😊' : code === 'ai_unavailable' ? 'I am a bit busy right now 😅 Please try again in a minute.' : t('error') }]);
    } finally { setBusy(false); }
  }, [busy]);

  useEffect(() => { if (q && consented && !msgs.length && !openSession) send(String(q)); }, [q, consented]); // eslint-disable-line react-hooks/exhaustive-deps

  // Reopen a past chat from History
  useEffect(() => {
    if (!openSession || !consented) return;
    session.current = String(openSession);
    api.chatDetail(String(openSession)).then((d) => setMsgs(d.messages.map((m) => m.role === 'user'
      ? { id: `u${m.id}`, who: 'user' as const, text: m.text }
      : { id: `b${m.id}`, who: 'bot' as const, text: m.text, messageId: m.id, reply: m.payload?.cards ? { ...(m.payload as Reply), suggestions: [] } : undefined }))).catch(() => {});
  }, [openSession, consented]);

  const newChat = () => { session.current = undefined; setMsgs([]); router.setParams({ session: undefined, q: undefined } as never); };

  const toggleMic = async () => {
    if (rec) {
      setRec(false);
      await recorder.stop();
      if (!recorder.uri) return;
      setBusy(true);
      try {
        const buf = await (await fetch(recorder.uri)).arrayBuffer();
        const { text } = await api.transcribe({ audioBase64: toBase64(buf), mimeType: Platform.OS === 'ios' ? 'audio/mp4' : 'audio/mp4', locale: locale() });
        setBusy(false);
        if (text) await send(text);
      } catch (e) {
        setBusy(false);
        if (e instanceof ApiError && e.code === 'login_required') setMsgs((x) => [...x, { id: `e${Date.now()}`, who: 'bot', login: true, text: "You've used your 2 free questions 🎉 Sign in or create a free account to keep chatting with me." }]);
        else Alert.alert(t('error'));
      }
      return;
    }
    const p = await AudioModule.requestRecordingPermissionsAsync();
    if (!p.granted) return;
    await recorder.prepareToRecordAsync();
    recorder.record();
    setRec(true);
  };

  const approve = async (planId: string, status: string) => {
    setApproving(planId);
    try {
      const r = await api.plan(status === 'verified' ? 'approve' : 'reverify', planId);
      if (r.approved) router.push(`/plan/${planId}`);
      else Alert.alert('Wayla', 'Something changed since the last check. I re-checked it, please review the plan again.');
    } catch { Alert.alert(t('error')); } finally { setApproving(undefined); }
  };

  const report = (m: Msg) => {
    Alert.alert(t('report'), 'What is wrong with this reply?', [
      { text: 'Wrong info', onPress: () => doReport(m, 'wrong_info') },
      { text: 'Offensive or unsafe', onPress: () => doReport(m, 'offensive') },
      { text: t('cancel'), style: 'cancel' },
    ]);
  };
  const doReport = async (m: Msg, reason: string) => {
    await api.report({ targetType: 'ai_reply', targetId: String(m.messageId ?? m.id), reason, details: m.text.slice(0, 1000) });
    Alert.alert(t('reported'));
  };

  if (!consented) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: C.bg, padding: 22, gap: 16, justifyContent: 'center' }}>
        <Mascot size={64} />
        <H size="h1">{t('consentTitle')}</H>
        <P sub>{t('consentBody')}</P>
        <Pressable onPress={() => router.push('/privacy')}><Text style={{ color: C.brand, fontWeight: '600' }}>{t('privacy')} ↗</Text></Pressable>
        <Btn title={t('consentAgree')} onPress={() => update({ ai_consent_at: new Date().toISOString() })} />
        <Btn title={t('consentLater')} kind="ghost" onPress={() => router.replace('/')} />
      </SafeAreaView>
    );
  }

  const lastBotId = [...msgs].reverse().find((m) => m.who === 'bot')?.id;

  const renderCard = (c: Card, i: number) => {
    if (c.type === 'checks') return <ChecksCard key={i} card={c} />;
    if (c.type === 'places') return <PlaceTiles key={i} card={c} />;
    if (c.type === 'map') return <MiniMap key={i} card={c} />;
    return <PlanCard key={i} card={c} approving={approving === c.planId} onApprove={() => approve(c.planId, c.status)} />;
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: C.bg }} edges={['top']}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 18, paddingVertical: 10, borderBottomWidth: 1, borderColor: C.line }}>
        <Mascot size={34} />
        <View style={{ flex: 1 }}>
          <Text style={{ fontWeight: '700', fontSize: F.h3 }}>Wayla</Text>
          <Text style={{ fontSize: F.tiny, color: C.good }}>● live checks on</Text>
        </View>
        <Pressable onPress={() => router.push({ pathname: '/history', params: { tab: 'chats' } })} hitSlop={8} accessibilityRole="button" accessibilityLabel="History"
          style={{ width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: C.brandSoft }}>
          <Icon name="clock" size={19} color={C.brand} />
        </Pressable>
        <Pressable onPress={newChat} hitSlop={8} accessibilityRole="button" accessibilityLabel="New chat"
          style={{ width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: C.brandSoft }}>
          <Text style={{ color: C.brand, fontSize: 22, lineHeight: 24, fontWeight: '600' }}>+</Text>
        </Pressable>
      </View>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding" keyboardVerticalOffset={0}>
        <FlatList ref={list} data={msgs} keyExtractor={(m) => m.id} contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: 16 }}
          onContentSizeChange={() => list.current?.scrollToEnd({ animated: true })}
          ListEmptyComponent={<Appear style={{ alignItems: 'center', gap: 10, marginTop: 60 }}><Float amp={6}><Mascot size={72} /></Float><H>{t('meetWayla')}</H><P sub style={{ textAlign: 'center' }}>{t('meetSub')}</P></Appear>}
          renderItem={({ item: m }) => m.who === 'user' ? (
            <Appear>
              <View style={{ alignSelf: 'flex-end', maxWidth: '85%', backgroundColor: C.brand, borderRadius: 18, borderBottomRightRadius: 6, padding: 12 }}>
                <Text style={{ color: '#fff', fontSize: F.body }}>{m.text}</Text>
              </View>
            </Appear>
          ) : (
            <Appear style={{ gap: 8 }}>
              {m.live && m.steps?.length ? (
                <View style={{ gap: 4 }}>
                  {m.steps.map((st, i) => (
                    <Animated.View key={i} entering={FadeIn.duration(250)} style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                      <Icon name="check" size={13} color={C.good} />
                      <Text style={{ fontSize: F.tiny, color: C.sub }}>{st}</Text>
                    </Animated.View>
                  ))}
                </View>
              ) : null}
              {m.reply ? <Text style={{ fontSize: F.tiny, color: C.faint }}>{t('steps')(m.reply.steps.thought, m.reply.steps.liveChecks)}</Text> : null}
              {m.live && !m.text ? (
                <Typing label={m.status || t('typing')} />
              ) : (
                <View style={{ alignSelf: 'flex-start', maxWidth: '92%', backgroundColor: C.card, borderWidth: 1, borderColor: C.line, borderRadius: 18, borderBottomLeftRadius: 6, padding: 12, gap: 6 }}>
                  <RichText text={m.text} />
                  {m.live ? <Animated.Text entering={FadeIn} style={{ fontSize: F.tiny, color: C.faint }}>{m.status?.startsWith('✍️') ? '✍️ typing…' : `${m.status ?? ''}`}</Animated.Text> : null}
                </View>
              )}
              {(m.live ? m.liveCards ?? [] : m.reply?.cards ?? []).map((c, i) => (
                <Animated.View key={`${m.id}c${i}`} entering={FadeInDown.delay(i * 80).springify().damping(16)}>{renderCard(c, i)}</Animated.View>
              ))}
              {m.login ? (
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  <Btn title="Sign in / Sign up" icon="user" onPress={() => router.push('/account')} style={{ flex: 1 }} />
                </View>
              ) : null}
              {m.reply?.suggestions?.length && m.id === lastBotId && !busy ? (
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                  {m.reply.suggestions.map((o, i) => (
                    <Animated.View key={o} entering={ZoomIn.delay(120 + i * 70).springify().damping(14)}>
                      <PressableScale onPress={() => send(o)} accessibilityRole="button" accessibilityLabel={o}
                        style={({ pressed }) => ({ minHeight: 40, paddingHorizontal: 14, borderRadius: 999, borderWidth: 1, borderColor: C.brand, backgroundColor: pressed ? C.brandSoft : C.card, flexDirection: 'row', alignItems: 'center', gap: 6 })}>
                        <Icon name="sparkle" size={14} color={C.brand} />
                        <Text style={{ color: C.brand, fontWeight: '600', fontSize: F.small }}>{o}</Text>
                      </PressableScale>
                    </Animated.View>
                  ))}
                </View>
              ) : null}
              {m.reply?.guestLeft === 1 && m.id === lastBotId ? (
                <Text style={{ fontSize: F.tiny, color: C.sub }}>1 free question left as a guest. <Text onPress={() => router.push('/account')} style={{ color: C.brand, fontWeight: '600' }}>Sign in</Text> to keep chatting.</Text>
              ) : null}
              {m.reply?.sources.length ? (
                <View style={{ gap: 4 }}>
                  <Text style={{ fontSize: F.tiny, color: C.faint }}>{t('sources')}</Text>
                  {m.reply.sources.map((s) => <Pressable key={s.uri} onPress={() => Linking.openURL(s.uri)}><Text numberOfLines={1} style={{ fontSize: F.small, color: C.brand }}>🌐 {s.title} ↗</Text></Pressable>)}
                </View>
              ) : null}
              {m.reply?.searchSuggestionsHtml ? <SearchSuggestions html={m.reply.searchSuggestionsHtml} /> : null}
              {m.reply ? (
                <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
                  <Text style={{ fontSize: F.tiny, color: C.faint }}>{t('aiLabel')}</Text>
                  <Pressable onPress={() => report(m)} hitSlop={10} accessibilityRole="button" accessibilityLabel={t('report')}><Icon name="flag" size={14} color={C.faint} /></Pressable>
                </View>
              ) : null}
            </Appear>
          )}
          keyboardShouldPersistTaps="handled"
        />
        <View style={{ marginHorizontal: 12, marginTop: 4, marginBottom: kb ? 8 : Math.max(insets.bottom, 12) + 76, flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: C.card, borderRadius: 24, borderWidth: 1, borderColor: C.line2, paddingLeft: 16, paddingRight: 6, minHeight: 54 }}>
          <TextInput value={draft} onChangeText={setDraft} placeholder={rec ? t('listening') : t('askWayla')} placeholderTextColor={C.faint} style={{ flex: 1, fontSize: F.body, color: C.text, paddingVertical: 10 }}
            multiline maxLength={2000} onSubmitEditing={() => send(draft)} accessibilityLabel={t('askWayla')} />
          <Pressable onPress={toggleMic} accessibilityRole="button" accessibilityLabel={t('speak')} style={{ width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: rec ? C.badBg : 'transparent' }}>
            <Icon name="mic" color={rec ? C.bad : C.text} size={22} />
          </Pressable>
          <PressableScale onPress={() => send(draft)} disabled={!draft.trim() || busy} accessibilityRole="button" accessibilityLabel={t('send')} style={{ width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: C.brand, opacity: !draft.trim() || busy ? 0.5 : 1 }}>
            <Icon name="send" color="#fff" size={20} />
          </PressableScale>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
