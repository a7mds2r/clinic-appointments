import { q, q1 } from './db';

export type LimitVerdict = 'ok' | 'too_many_phone' | 'too_many_ip';

function numberFromEnv(name: string, fallback: number): number {
  const value = Number(process.env[name]);
  return Number.isFinite(value) && value > 0 ? value : fallback;
}

/** Keeps one number from filling the clinic, and one address from filling the site. */
export async function checkBookingLimits(ip: string, phone: string): Promise<LimitVerdict> {
  const maxOpenPerPhone = numberFromEnv('MAX_OPEN_BOOKINGS', 3);
  const maxPerIpPerHour = numberFromEnv('MAX_BOOKINGS_PER_IP_HOUR', 6);

  const open = await q1<{ n: string }>(
    `select count(*)::text as n from appointments
     where patient_phone = $1 and status in ('booked', 'confirmed') and appt_date >= current_date`,
    [phone],
  );
  if (Number(open?.n ?? 0) >= maxOpenPerPhone) return 'too_many_phone';

  const recent = await q1<{ n: string }>(
    `select count(*)::text as n from booking_attempts
     where ip = $1 and created_at > now() - interval '1 hour'`,
    [ip],
  );
  if (Number(recent?.n ?? 0) >= maxPerIpPerHour) return 'too_many_ip';

  return 'ok';
}

export async function recordBookingAttempt(ip: string, phone: string | null): Promise<void> {
  try {
    await q(`insert into booking_attempts (ip, phone) values ($1, $2)`, [ip, phone]);
  } catch {
    // never let bookkeeping break a booking
  }
}
