import React from 'react';
import { Text, View } from 'react-native';
import { C, F } from '@/lib/theme';

/** Turns Wayla's short markdown-ish reply into tidy rows: bullets become icon rows, **bold** stays bold. */
const isEmoji = (s: string) => {
  const cp = s.codePointAt(0) ?? 0;
  return cp >= 0x2190 && !/[A-Za-z0-9؀-ۿഀ-ൿऀ-ॿ]/.test(s[0]);
};

function leadingEmoji(line: string): [string | undefined, string] {
  const m = line.match(/^(\S+)\s+(.*)$/);
  if (m && isEmoji(m[1]) && m[1].length <= 8) return [m[1], m[2]];
  return [undefined, line];
}

function Inline({ text, style }: { text: string; style?: object }) {
  const parts = text.split(/(\*\*[^*]+\*\*)/g).filter(Boolean);
  return (
    <Text style={[{ fontSize: F.body, color: C.text, lineHeight: 21 }, style]}>
      {parts.map((p, i) => p.startsWith('**') && p.endsWith('**')
        ? <Text key={i} style={{ fontWeight: '700' }}>{p.slice(2, -2)}</Text>
        : <Text key={i}>{p.replace(/\*/g, '')}</Text>)}
    </Text>
  );
}

export function RichText({ text }: { text: string }) {
  const lines = text.split('\n').map((l) => l.trim()).filter(Boolean);
  return (
    <View style={{ gap: 8 }}>
      {lines.map((raw, i) => {
        const heading = raw.match(/^#{1,4}\s+(.*)$/);
        if (heading) return <Inline key={i} text={heading[1]} style={{ fontWeight: '700', fontSize: F.h3 }} />;
        const bullet = raw.match(/^(?:[-*•]|\d+[.)])\s+(.*)$/);
        const body = bullet ? bullet[1] : raw;
        const [icon, rest] = leadingEmoji(body);
        if (!bullet && !icon) return <Inline key={i} text={raw} />;
        return (
          <View key={i} style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 10 }}>
            <View style={{ width: 28, height: 28, borderRadius: 14, backgroundColor: C.brandSoft, alignItems: 'center', justifyContent: 'center' }}>
              {icon ? <Text style={{ fontSize: 14 }}>{icon}</Text> : <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: C.brand }} />}
            </View>
            <View style={{ flex: 1, paddingTop: 3 }}><Inline text={rest} /></View>
          </View>
        );
      })}
    </View>
  );
}
