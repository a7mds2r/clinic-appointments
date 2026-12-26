import { q, q1 } from './db';

/**
 * The clinic login is a phone number and a password, nothing else. Without a
 * cap, a stranger can sit on it all night. Failures are counted in the database
 * so they survive serverless cold starts.
 */
const MAX_FAILURES = 10;
const WINDOW = "interval '15 minutes'";

export async function loginBlocked(phone: string, ip: string): Promise<boolean> {
  const row = await q1<{ n: string }>(
    `select count(*)::text as n from login_attempts
     where created_at > now() - ${WINDOW} and (phone = $1 or ip = $2)`,
    [phone, ip],
  );
  return Number(row?.n ?? 0) >= MAX_FAILURES;
}

export async function recordLoginFailure(phone: string, ip: string): Promise<void> {
  try {
    await q(`insert into login_attempts (phone, ip) values ($1, $2)`, [phone, ip]);
    await q(`delete from login_attempts where created_at < now() - interval '2 days'`);
  } catch {
    // bookkeeping must never block a sign-in attempt
  }
}

export async function clearLoginFailures(phone: string): Promise<void> {
  try {
    await q(`delete from login_attempts where phone = $1`, [phone]);
  } catch {
    // ignore
  }
}
