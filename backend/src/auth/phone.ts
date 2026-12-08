/** "+974 5512 3456", "55123456" (Qatar default), "00919876543210" -> E.164, or null if it is not a phone number. */
export function normalizePhone(raw: string, defaultCc = '974'): string | null {
  let v = raw.replace(/[\s\-().]/g, '');
  if (v.startsWith('00')) v = `+${v.slice(2)}`;
  if (!v.startsWith('+')) v = v.length === 8 ? `+${defaultCc}${v}` : `+${v}`;
  return /^\+[1-9][0-9]{6,14}$/.test(v) ? v : null;
}
