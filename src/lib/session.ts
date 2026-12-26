import crypto from 'node:crypto';

export const SESSION_COOKIE = 'clinic_session';

/** The placeholder that used to be the fallback. It is public, so it is not a key. */
const INSECURE_DEFAULT = 'dev-session-secret-change-me';

/**
 * The signing key, or nothing. A missing SESSION_SECRET used to fall back to a
 * constant that sits in this repository, which would let anyone mint a clinic
 * session. Unconfigured now means "no sessions", never "anyone's session".
 */
function secret(): string | null {
  const value = process.env.SESSION_SECRET;
  if (!value || value === INSECURE_DEFAULT) return null;
  return value;
}

export function sessionConfigured(): boolean {
  return secret() !== null;
}

function sign(key: string, value: string): string {
  return crypto.createHmac('sha256', key).update(value).digest('base64url');
}

export function makeSession(staffId: number, hours = 12): string | null {
  const key = secret();
  if (!key) return null;
  const expires = Date.now() + hours * 3600_000;
  const payload = `${expires}.${staffId}`;
  return `${payload}.${sign(key, payload)}`;
}

/** Returns the staff id when the cookie is genuine and unexpired. */
export function readSession(value: string | undefined | null): number | null {
  const key = secret();
  if (!key || !value) return null;
  const parts = value.split('.');
  if (parts.length !== 3) return null;
  const [expiresRaw, staffRaw, signature] = parts;
  const expires = Number(expiresRaw);
  const staffId = Number(staffRaw);
  if (!expires || !staffId || Date.now() > expires) return null;
  const expected = sign(key, `${expiresRaw}.${staffRaw}`);
  const a = Buffer.from(signature);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  return staffId;
}
