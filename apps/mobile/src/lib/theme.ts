// Clean minimal theme v4 (blue, Nihal 2026-12-08): cool off-white, white cards, hairlines, blue + gold accents.
export const C = {
  bg: '#F6F8FC',
  card: '#FFFFFF',
  line: '#E9EDF4',
  line2: '#DCE2EC',
  text: '#111827',
  sub: '#5B6474',
  faint: '#8F98A8',
  brand: '#1F5FD1',
  brandDark: '#163F99',
  brandSoft: '#EAF1FD',
  sky: '#4F8BF5',
  gold: '#E9C987',
  goldDeep: '#B88A2E',
  good: '#0F5E4C', goodBg: '#E3F1EC',
  warn: '#9A4A00', warnBg: '#FFF1DE',
  bad: '#A61B1B', badBg: '#FBEBEB',
  plainBg: '#EEF1F6',
};
export const R = { card: 18, pill: 999, btn: 14 };
export const shadow = { shadowColor: '#111', shadowOpacity: 0.045, shadowRadius: 12, shadowOffset: { width: 0, height: 4 }, elevation: 1 };
export const F = { h1: 26, h2: 20, h3: 16, body: 15, small: 13, tiny: 11.5 };
export const tone = (s: 'good' | 'warn' | 'bad' | 'plain') =>
  s === 'good' ? { fg: C.good, bg: C.goodBg } : s === 'warn' ? { fg: C.warn, bg: C.warnBg } : s === 'bad' ? { fg: C.bad, bg: C.badBg } : { fg: C.text, bg: C.plainBg };
