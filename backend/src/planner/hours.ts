// Pure opening-hours logic for Google Places periods (day 0 = Sunday, local Doha time).
export interface GPeriod { open: { day: number; hour: number; minute: number }; close?: { day: number; hour: number; minute: number } }
export interface HoursSource { currentOpeningHours?: { periods?: GPeriod[] }; regularOpeningHours?: { periods?: GPeriod[] } }

/** Is the place open for the whole window, using Google periods (day 0 = Sunday, local time). */
export function openForWindow(p: HoursSource, startIso: string, endIso: string): { open: boolean | null; closesAt?: string; opensAt?: string } {
  const periods = p.currentOpeningHours?.periods ?? p.regularOpeningHours?.periods;
  if (!periods?.length) return { open: null };
  // 24h places have a single period with no close
  if (periods.length === 1 && !periods[0].close) return { open: true, closesAt: '24 hours' };
  const toWeekMin = (iso: string) => {
    const d = new Date(new Date(iso).getTime() + 180 * 60000); // Doha UTC+3
    return d.getUTCDay() * 1440 + d.getUTCHours() * 60 + d.getUTCMinutes();
  };
  const s = toWeekMin(startIso);
  let e = toWeekMin(endIso);
  if (e < s) e += 7 * 1440;
  for (const per of periods) {
    if (!per.close) continue;
    const o = per.open.day * 1440 + per.open.hour * 60 + per.open.minute;
    let c = per.close.day * 1440 + per.close.hour * 60 + per.close.minute;
    if (c <= o) c += 7 * 1440;
    for (const shift of [0, 7 * 1440]) {
      if (s + shift >= o && e + shift <= c) {
        const hh = per.close.hour % 12 || 12;
        return { open: true, closesAt: `${hh}:${String(per.close.minute).padStart(2, '0')} ${per.close.hour >= 12 ? 'PM' : 'AM'}` };
      }
    }
  }
  return { open: false };
}

