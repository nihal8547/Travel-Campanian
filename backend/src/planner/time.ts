// Doha is UTC+3 all year (no DST), which keeps the maths simple and testable.
export const DOHA_OFFSET_MIN = 180;

export const addMin = (iso: string, min: number) => new Date(new Date(iso).getTime() + min * 60000).toISOString();
export const diffMin = (a: string, b: string) => Math.round((new Date(a).getTime() - new Date(b).getTime()) / 60000);
export const maxIso = (a: string, b: string) => (new Date(a) > new Date(b) ? a : b);

/** Local Doha hour (0-23, fractional) of an ISO time */
export function dohaHour(iso: string): number {
  const d = new Date(new Date(iso).getTime() + DOHA_OFFSET_MIN * 60000);
  return d.getUTCHours() + d.getUTCMinutes() / 60;
}

/** "4:15 PM" in Doha time */
export function dohaClock(iso: string): string {
  const d = new Date(new Date(iso).getTime() + DOHA_OFFSET_MIN * 60000);
  let h = d.getUTCHours();
  const m = d.getUTCMinutes();
  const ap = h >= 12 ? 'PM' : 'AM';
  h = h % 12 || 12;
  return `${h}:${String(m).padStart(2, '0')} ${ap}`;
}

/** ISO time for a Doha local date + HH:mm */
export function dohaToIso(date: string, hhmm: string): string {
  return new Date(`${date}T${hhmm}:00+03:00`).toISOString();
}

/** Round up to the next 5 minutes, keeps plans readable */
export function roundUp5(iso: string): string {
  const t = new Date(iso).getTime();
  const step = 5 * 60000;
  return new Date(Math.ceil(t / step) * step).toISOString();
}
