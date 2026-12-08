// Clean minimal theme v3 (matches the design canvas): off-white, white cards, hairlines, maroon + gold accents.
export const C = {
  bg: '#FAFAF8',
  card: '#FFFFFF',
  line: '#EFEFEB',
  line2: '#E4E4DF',
  text: '#1D1B1A',
  sub: '#6B6660',
  faint: '#9A948D',
  maroon: '#7A1131',
  maroonDark: '#5E0B24',
  gold: '#E9C987',
  goldDeep: '#B88A2E',
  good: '#0F5E4C', goodBg: '#E3F1EC',
  warn: '#9A4A00', warnBg: '#FFF1DE',
  bad: '#A61B1B', badBg: '#FBEBEB',
  plainBg: '#F1ECE2',
};
export const R = { card: 18, pill: 999, btn: 14 };
export const shadow = { shadowColor: '#111', shadowOpacity: 0.045, shadowRadius: 12, shadowOffset: { width: 0, height: 4 }, elevation: 1 };
export const F = { h1: 26, h2: 20, h3: 16, body: 15, small: 13, tiny: 11.5 };
export const tone = (s: 'good' | 'warn' | 'bad' | 'plain') =>
  s === 'good' ? { fg: C.good, bg: C.goodBg } : s === 'warn' ? { fg: C.warn, bg: C.warnBg } : s === 'bad' ? { fg: C.bad, bg: C.badBg } : { fg: C.text, bg: C.plainBg };
