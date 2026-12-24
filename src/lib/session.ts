import crypto from 'node:crypto';

export const SESSION_COOKIE = 'clinic_session';

function secret(): string {
  return process.env.SESSION_SECRET || 'dev-session-secret-change-me';
}

function sign(value: string): string {
  return crypto.createHmac('sha256', secret()).update(value).digest('base64url');
}

export function makeSession(staffId: number, hours = 12): string {
  const expires = Date.now() + hours * 3600_000;
  const payload = `${expires}.${staffId}`;
  return `${payload}.${sign(payload)}`;
}

/** Returns the staff id when the cookie is genuine and unexpired. */
export function readSession(value: string | undefined | null): number | null {
  if (!value) return null;
  const parts = value.split('.');
  if (parts.length !== 3) return null;
  const [expiresRaw, staffRaw, signature] = parts;
  const expires = Number(expiresRaw);
  const staffId = Number(staffRaw);
  if (!expires || !staffId || Date.now() > expires) return null;
  const expected = sign(`${expiresRaw}.${staffRaw}`);
  const a = Buffer.from(signature);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  return staffId;
}
