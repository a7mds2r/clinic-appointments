import crypto from 'node:crypto';

/**
 * The cron routes send reminders and summaries, so they must never run for a
 * stranger. Vercel sends `Authorization: Bearer <CRON_SECRET>`; a `?key=` is
 * kept for a manual run from a terminal.
 *
 * Missing CRON_SECRET is treated as misconfiguration, not as "open to all":
 * an unauthenticated call would mail real patients.
 */
export type CronAuth = { ok: true } | { ok: false; status: number; error: string };

export function cronAuthorized(request: Request): CronAuth {
  const secret = process.env.CRON_SECRET;
  if (!secret) return { ok: false, status: 503, error: 'cron_secret_not_configured' };

  const header = request.headers.get('authorization') ?? '';
  const fromHeader = header.toLowerCase().startsWith('bearer ') ? header.slice(7).trim() : '';
  const provided = fromHeader || new URL(request.url).searchParams.get('key') || '';

  const a = Buffer.from(provided);
  const b = Buffer.from(secret);
  const match = a.length === b.length && crypto.timingSafeEqual(a, b);
  return match ? { ok: true } : { ok: false, status: 401, error: 'unauthorized' };
}
