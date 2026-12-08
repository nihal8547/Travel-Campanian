import React from 'react';
import { Linking } from 'react-native';
import { PRIVACY_URL } from '@/lib/config';
import { Btn, Card, H, P, Screen } from '@/components/ui';

// Short in-app summary; the full policy is hosted (docs/PRIVACY_POLICY.md) and linked in Play Console.
export default function Privacy() {
  const items: [string, string][] = [
    ['What we collect', 'Your preferences, plans, chats with Wayla (kept 90 days), approximate location for nearby ideas, and precise location only during a trip you start.'],
    ['Who we share with', 'Google (Gemini AI, Maps, Weather) to answer you, our own servers to store your data, Expo and Google to deliver notifications, and our flight partner only when you open a booking link. We never sell your data.'],
    ['AI', 'Wayla is an AI assistant. Replies can be wrong; live checks and sources are shown. Report any bad reply with the flag button.'],
    ['Your rights (Qatar PDPPL)', 'See, download or delete your data any time from the Me tab. Deleting your account removes your data within 30 days from backups.'],
    ['Children', 'Wayla is not meant for children under 13.'],
  ];
  return (
    <Screen bottomNav={false}>
      <H size="h1">Privacy</H>
      {items.map(([h, b]) => <Card key={h}><H size="h3">{h}</H><P sub>{b}</P></Card>)}
      <Btn title="Read the full policy" kind="soft" onPress={() => Linking.openURL(PRIVACY_URL)} />
    </Screen>
  );
}
