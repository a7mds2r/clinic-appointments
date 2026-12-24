const ARABIC_DIGITS = /[\u0660-\u0669\u06F0-\u06F9]/g;

function toAsciiDigits(input: string): string {
  return input.replace(ARABIC_DIGITS, (ch) => {
    const code = ch.codePointAt(0) as number;
    return String(code >= 0x06f0 ? code - 0x06f0 : code - 0x0660);
  });
}

/** Returns a canonical Egyptian number (01xxxxxxxxx or 0xxxxxxxx) or null. */
export function normalizePhone(raw: unknown): string | null {
  if (raw === null || raw === undefined) return null;
  let s = toAsciiDigits(String(raw)).replace(/[^\d+]/g, '');
  if (s.startsWith('+')) s = s.slice(1);
  if (s.startsWith('00')) s = s.slice(2);
  if (s.startsWith('20') && s.length >= 11) s = `0${s.slice(2)}`;
  if (/^1[0125]\d{8}$/.test(s)) s = `0${s}`;
  if (/^01[0125]\d{8}$/.test(s)) return s;
  if (/^0[2-9]\d{7,8}$/.test(s)) return s;
  return null;
}

export function isMobile(phone: string): boolean {
  return /^01[0125]\d{8}$/.test(phone);
}

/** 01012345678 -> 201012345678 (what wa.me expects). */
export function whatsappNumber(phone: string): string {
  const normalized = normalizePhone(phone) ?? phone.replace(/\D/g, '');
  return normalized.startsWith('0') ? `2${normalized}` : normalized;
}

export function prettyPhone(phone: string): string {
  const p = normalizePhone(phone) ?? phone;
  if (/^01\d{9}$/.test(p)) return `${p.slice(0, 4)} ${p.slice(4, 7)} ${p.slice(7)}`;
  return p;
}
