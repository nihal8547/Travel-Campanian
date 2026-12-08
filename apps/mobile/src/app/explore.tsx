import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Linking, RefreshControl, ScrollView, Text, View } from 'react-native';
import { useLocalSearchParams, router } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { api } from '@/lib/api';
import { t } from '@/lib/i18n';
import { C, F, R, shadow } from '@/lib/theme';
import { Btn, H, P, Pill } from '@/components/ui';
import { Icon, IconDot } from '@/components/Icon';
import { Appear, PressableScale } from '@/components/Motion';
import { SearchSuggestions } from '@/components/SearchSuggestions';

type Ev = Awaited<ReturnType<typeof api.events>>[number];
type Offers = Awaited<ReturnType<typeof api.offers>>;
const when = (iso: string) => new Date(iso).toLocaleString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Qatar' });
const host = (u?: string | null) => { try { return u ? new URL(u).hostname.replace(/^www\./, '') : ''; } catch { return ''; } };
const CAT_ICON: Record<string, string> = { fireworks: 'sparkle', concert: 'ticket', festival: 'sparkle', sport: 'star', family: 'user', exhibition: 'globe', food: 'bowl' };

function Badge({ ok }: { ok: boolean }) {
  return (
    <View style={{ alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 4, borderRadius: 8, paddingHorizontal: 8, paddingVertical: 3, backgroundColor: ok ? C.goodBg : C.brandSoft }}>
      <Text style={{ fontSize: 11 }}>{ok ? '✅' : '🌐'}</Text>
      <Text style={{ fontSize: F.tiny, fontWeight: '700', color: ok ? C.good : C.brand }}>{ok ? 'Verified' : 'Found online · check details'}</Text>
    </View>
  );
}

const box = { backgroundColor: C.card, borderRadius: R.card, borderWidth: 1, borderColor: C.line, padding: 14, gap: 10, ...shadow } as const;

export default function Explore() {
  const params = useLocalSearchParams<{ tab?: string }>();
  const [tab, setTab] = useState<'events' | 'offers'>(params.tab === 'offers' ? 'offers' : 'events');
  const [events, setEvents] = useState<Ev[] | null>(null);
  const [offers, setOffers] = useState<Offers | null>(null);
  const [web, setWeb] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    if (tab === 'events') {
      const from = new Date(Date.now() - 6 * 3600e3).toISOString();
      const to = new Date(Date.now() + 14 * 864e5).toISOString();
      await api.events(from, to).then(setEvents).catch(() => setEvents([]));
    } else {
      await api.offers(undefined, undefined, web).then(setOffers).catch(() => setOffers({ verified: [], found: [], web: [], webLabel: '', searchSuggestionsHtml: null }));
    }
  }, [tab, web]);
  useEffect(() => { if (tab === 'offers') setOffers(null); load(); }, [load, tab]);

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: C.bg }} edges={['top']}>
      <ScrollView contentContainerStyle={{ padding: 18, paddingBottom: 120, gap: 14 }}
        refreshControl={<RefreshControl refreshing={refreshing} colors={[C.brand]} tintColor={C.brand} onRefresh={async () => { setRefreshing(true); await load(); setRefreshing(false); }} />}>
        <Appear><H size="h1">{t('explore')}</H></Appear>
        <Appear i={1}><P sub small>Events and offers in Qatar, found live from the web and updated twice a day. ✅ means our team checked it.</P></Appear>
        <Appear i={2}>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Pill label={t('events')} icon="cal" active={tab === 'events'} onPress={() => setTab('events')} />
            <Pill label={t('offers')} icon="tag" active={tab === 'offers'} onPress={() => setTab('offers')} />
          </View>
        </Appear>

        {tab === 'events' ? (
          events === null ? <ActivityIndicator color={C.brand} /> : events.length === 0 ? (
            <Appear><View style={[box, { alignItems: 'center' }]}>
              <IconDot name="sparkle" fg={C.goldDeep} bg="#FBF3E0" size={48} />
              <P sub style={{ textAlign: 'center' }}>Looking for events online right now. Pull down to refresh in a minute, or ask Wayla.</P>
              <Btn title="Ask Wayla what's on" kind="soft" icon="chat" onPress={() => router.push({ pathname: '/wayla', params: { q: 'What events are happening in Qatar this week?' } })} />
            </View></Appear>
          ) : events.map((e, i) => (
            <Appear key={e.id} i={i + 3}>
              <View style={box}>
                <View style={{ flexDirection: 'row', gap: 12, alignItems: 'flex-start' }}>
                  <IconDot name={CAT_ICON[e.category] ?? 'cal'} fg={C.goldDeep} bg="#FBF3E0" size={42} />
                  <View style={{ flex: 1, gap: 4 }}>
                    <Text numberOfLines={2} style={{ fontWeight: '700', fontSize: F.h3, color: C.text }}>{e.title_en}</Text>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}><Icon name="clock" size={13} color={C.sub} /><Text style={{ fontSize: F.small, color: C.sub }}>{when(e.starts_at)}</Text></View>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}><Icon name="pin" size={13} color={C.sub} /><Text numberOfLines={1} style={{ flex: 1, fontSize: F.small, color: C.sub }}>{e.venue_name}</Text></View>
                    <Text style={{ fontSize: F.small, color: C.text }}>{e.is_free ? '🎟️ Free entry' : e.price_min_qar ? `🎟️ From QAR ${e.price_min_qar}` : '🎟️ Tickets on the source site'}{e.nearest_metro ? ` · 🚇 ${e.nearest_metro}` : ''}</Text>
                  </View>
                </View>
                <Badge ok={e.verified !== false} />
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                  <Btn title="Plan my visit" kind="soft" icon="route" onPress={() => router.push({ pathname: '/wayla', params: { q: `Plan my visit to "${e.title_en}" at ${e.venue_name} on ${when(e.starts_at)}: weather, traffic from my location, when to leave` } })} />
                  {e.ticket_url ? <Btn title="Tickets" kind="ghost" icon="ticket" onPress={() => Linking.openURL(e.ticket_url!)} /> : null}
                  {!e.ticket_url && e.source_url ? <Btn title={host(e.source_url) || 'Source'} kind="ghost" icon="globe" onPress={() => Linking.openURL(e.source_url!)} /> : null}
                </View>
              </View>
            </Appear>
          ))
        ) : offers === null ? <ActivityIndicator color={C.brand} /> : (
          <>
            {[...offers.verified.map((o) => ({ ...o, ok: true })), ...(offers.found ?? []).map((o) => ({ ...o, ok: false, source_type: 'web' }))].map((o, i) => (
              <Appear key={o.id} i={i + 3}>
                <PressableScale onPress={() => { const u = o.url ?? ('source_url' in o ? (o.source_url as string | undefined) : undefined); if (u) Linking.openURL(String(u)); }} style={box}>
                  <View style={{ flexDirection: 'row', gap: 12, alignItems: 'flex-start' }}>
                    <IconDot name="tag" fg={C.warn} bg={C.warnBg} size={42} />
                    <View style={{ flex: 1, gap: 3 }}>
                      <Text numberOfLines={1} style={{ fontWeight: '700', fontSize: F.h3, color: C.text }}>{o.merchant_name}</Text>
                      <Text numberOfLines={2} style={{ fontSize: F.small, color: C.text }}>{o.discount_text ?? o.title}</Text>
                      <Text style={{ fontSize: F.tiny, color: C.sub }}>⏳ Ends {new Date(o.ends_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'Asia/Qatar' })}</Text>
                    </View>
                    <Text style={{ color: C.faint, fontSize: 18 }}>↗</Text>
                  </View>
                  <Badge ok={o.ok} />
                </PressableScale>
              </Appear>
            ))}
            {!offers.verified.length && !(offers.found ?? []).length ? <P sub>No offers found yet. Try the web search below.</P> : null}
            {!web ? <Btn title="Search more offers online now" kind="soft" icon="globe" onPress={() => setWeb(true)} /> : null}
            {offers.web.length ? <P small sub>{t('fromWeb')}</P> : null}
            {offers.web.map((o, i) => (
              <Appear key={o.url} i={i}>
                <PressableScale onPress={() => Linking.openURL(o.url)} style={box}>
                  <Text style={{ fontWeight: '700', color: C.text }}>{o.merchant}: {o.title}</Text>
                  <P small sub>{o.detail}</P>
                  <Badge ok={false} />
                </PressableScale>
              </Appear>
            ))}
            {offers.searchSuggestionsHtml ? <SearchSuggestions html={offers.searchSuggestionsHtml} /> : null}
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}
