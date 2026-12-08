import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Linking, Pressable, Text, View } from 'react-native';
import { useLocalSearchParams, router } from 'expo-router';
import { supabase } from '@/lib/supabase';
import { api } from '@/lib/api';
import { t } from '@/lib/i18n';
import { C, F } from '@/lib/theme';
import { Btn, Card, H, P, Pill, Screen, s } from '@/components/ui';
import { IconDot } from '@/components/Icon';
import { SearchSuggestions } from '@/components/SearchSuggestions';

interface Ev { id: string; title_en: string; category: string; venue_name: string; starts_at: string; is_free: boolean; price_min_qar: number | null; ticket_url: string | null; nearest_metro: string | null; source_name: string }
const when = (iso: string) => new Date(iso).toLocaleString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Qatar' });

export default function Explore() {
  const params = useLocalSearchParams<{ tab?: string }>();
  const [tab, setTab] = useState<'events' | 'offers'>(params.tab === 'offers' ? 'offers' : 'events');
  const [events, setEvents] = useState<Ev[] | null>(null);
  const [offers, setOffers] = useState<Awaited<ReturnType<typeof api.offers>> | null>(null);
  const [web, setWeb] = useState(false);

  useEffect(() => {
    if (tab === 'events') {
      const from = new Date(Date.now() - 6 * 3600e3).toISOString();
      const to = new Date(Date.now() + 14 * 864e5).toISOString();
      supabase.from('events').select('id,title_en,category,venue_name,starts_at,is_free,price_min_qar,ticket_url,nearest_metro,source_name').gte('starts_at', from).lte('starts_at', to).order('starts_at').limit(40)
        .then(({ data }) => setEvents((data as Ev[]) ?? []));
    } else {
      setOffers(null);
      api.offers(undefined, undefined, web).then(setOffers).catch(() => setOffers({ verified: [], web: [], webLabel: '', searchSuggestionsHtml: null }));
    }
  }, [tab, web]);

  return (
    <Screen>
      <H size="h1">{t('explore')}</H>
      <View style={[s.row, { flexWrap: 'wrap' }]}>
        <Pill label={t('events')} icon="cal" active={tab === 'events'} onPress={() => setTab('events')} />
        <Pill label={t('offers')} icon="tag" active={tab === 'offers'} onPress={() => setTab('offers')} />
        <Pill label={t('flightsHome')} icon="plane" onPress={() => router.push('/flights')} />
      </View>
      {tab === 'events' ? (
        events === null ? <ActivityIndicator color={C.maroon} /> : events.length === 0 ? <P sub>No verified events in the next 2 weeks yet. Ask Wayla, she can search the web too.</P> :
          events.map((e) => (
            <Card key={e.id}>
              <View style={s.row}>
                <IconDot name={e.category === 'fireworks' ? 'sparkle' : 'cal'} fg={C.goldDeep} bg="#FBF3E0" size={40} />
                <View style={{ flex: 1 }}>
                  <Text style={{ fontWeight: '700', fontSize: F.h3 }}>{e.title_en}</Text>
                  <P small sub>{when(e.starts_at)} · {e.venue_name}</P>
                </View>
              </View>
              <P small>{e.is_free ? 'Free entry' : e.price_min_qar ? `From QAR ${e.price_min_qar}` : 'Tickets on source'}{e.nearest_metro ? ` · Metro: ${e.nearest_metro}` : ''}</P>
              <View style={[s.row, { flexWrap: 'wrap' }]}>
                <Btn title="How to get there" kind="soft" icon="route" onPress={() => router.push({ pathname: '/wayla', params: { q: `How do I get to ${e.title_en} at ${e.venue_name} by car and by metro, and when should I leave?` } })} />
                {e.ticket_url ? <Btn title="Tickets" kind="ghost" icon="ticket" onPress={() => Linking.openURL(e.ticket_url!)} /> : null}
              </View>
              <Text style={{ fontSize: F.tiny, color: C.faint }}>Verified · {e.source_name}</Text>
            </Card>
          ))
      ) : offers === null ? <ActivityIndicator color={C.maroon} /> : (
        <>
          {offers.verified.map((o) => (
            <Pressable key={o.id} onPress={() => o.url && Linking.openURL(o.url)}>
              <Card>
                <View style={s.row}>
                  <IconDot name="tag" fg={C.warn} bg={C.warnBg} size={40} />
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontWeight: '700', fontSize: F.h3 }}>{o.merchant_name}</Text>
                    <P small>{o.discount_text ?? o.title}</P>
                    <P small sub>Ends {new Date(o.ends_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'Asia/Qatar' })} · {o.source_type === 'partner' ? 'Partner' : o.source_type === 'web' ? 'From the web' : 'Verified'}</P>
                  </View>
                </View>
              </Card>
            </Pressable>
          ))}
          {!web ? <Btn title="Also search the web" kind="soft" icon="globe" onPress={() => setWeb(true)} /> : null}
          {offers.web.length ? <P small sub>{t('fromWeb')}</P> : null}
          {offers.web.map((o) => (
            <Pressable key={o.url} onPress={() => Linking.openURL(o.url)}>
              <Card><Text style={{ fontWeight: '700' }}>{o.merchant}: {o.title}</Text><P small sub>{o.detail}</P></Card>
            </Pressable>
          ))}
          {offers.searchSuggestionsHtml ? <SearchSuggestions html={offers.searchSuggestionsHtml} /> : null}
        </>
      )}
    </Screen>
  );
}
