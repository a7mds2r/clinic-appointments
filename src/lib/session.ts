import crypto from 'node:crypto';

export const SESSION_COOKIE = 'clinic_session';

export function staffPassword(): string {
  return process.env.STAFF_PASSWORD || 'clinic1234';
}

function secret(): string {
  return process.env.SESSION_SECRET || `clinic:${staffPassword()}`;
}

function sign(value: string): string {
  return crypto.createHmac('sha256', secret()).update(value).digest('base64url');
}

export function checkPassword(input: string): boolean {
  const given = Buffer.from(String(input ?? ''));
  const expected = Buffer.from(staffPassword());
  if (given.length !== expected.length) return false;
  return crypto.timingSafeEqual(given, expected);
}

export function makeSession(hours = 12): string {
  const expires = Date.now() + hours * 3600_000;
  return `${expires}.${sign(String(expires))}`;
}

export function isValidSession(value: string | undefined | null): boolean {
  if (!value) return false;
  const [expiresRaw, signature] = value.split('.');
  const expires = Number(expiresRaw);
  if (!expires || !signature || Date.now() > expires) return false;
  const expected = sign(String(expires));
  const a = Buffer.from(signature);
  const b = Buffer.from(expected);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
