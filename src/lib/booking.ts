import crypto from 'node:crypto';
import { q, q1 } from './db';
import {
  doctorOffersService,
  getRanges,
  getService,
  getDoctor,
  getSettings,
  getTakenStarts,
  minStartFor,
} from './data';
import { normalizePhone } from './phone';
import { isBookableSlot, slotsForDay } from './slots';
import { addDaysISO, diffDays, isISODate, localNow, weekdayOfISO } from './tz';

export type BookingError =
  | 'name'
  | 'phone'
  | 'email'
  | 'date'
  | 'service'
  | 'doctor'
  | 'closed'
  | 'slot'
  | 'past'
  | 'lead'
  | 'conflict'
  | 'limit'
  | 'busy'
  | 'unknown';

export const BOOKING_ERROR: Record<BookingError, string> = {
  name: 'اكتب اسم المريض (٣ حروف على الأقل).',
  phone: 'رقم الموبايل مش مظبوط. اكتبه زي كده: 01012345678',
  email: 'الإيميل مش مظبوط. سيب خانته فاضية لو مش عايز تذكير.',
  date: 'اليوم ده مش متاح للحجز.',
  service: 'الخدمة دي مش متاحة.',
  doctor: 'الدكتور ده مش بيعمل الخدمة دي.',
  closed: 'العيادة مقفولة في اليوم ده.',
  slot: 'الميعاد ده مش من مواعيد العيادة.',
  past: 'اليوم ده عدّى.',
  lead: 'الميعاد قريب جدًا. اختار ميعاد بعده بنص ساعة على الأقل.',
  conflict: 'الميعاد ده اتحجز حالًا. اختار ميعاد تاني.',
  limit: 'عندك حجوزات مفتوحة كتير بنفس الرقم. كلم العيادة لو محتاج أكتر.',
  busy: 'محاولات كتير في وقت قصير. استنى شوية وجرب تاني.',
  unknown: 'حصلت مشكلة، جرّب تاني.',
};

export type BookingInput = {
  serviceId: number;
  doctorId: number;
  date: string;
  startMin: number;
  name: string;
  phone: string;
  email?: string;
  notes?: string;
};

export type BookingResult =
  | { ok: true; token: string }
  | { ok: false; error: BookingError };

export function newToken(): string {
  return crypto.randomBytes(9).toString('base64url');
}

export function bookingRef(token: string): string {
  return token.slice(0, 6).toUpperCase();
}

export async function createAppointment(input: BookingInput): Promise<BookingResult> {
  const name = (input.name ?? '').trim().replace(/\s+/g, ' ');
  if (name.length < 3 || name.length > 80) return { ok: false, error: 'name' };

  const phone = normalizePhone(input.phone);
  if (!phone) return { ok: false, error: 'phone' };

  const emailRaw = (input.email ?? '').trim().toLowerCase();
  if (emailRaw && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(emailRaw)) return { ok: false, error: 'email' };
  const email = emailRaw || null;

  const notes = (input.notes ?? '').trim().slice(0, 500) || null;

  if (!isISODate(input.date)) return { ok: false, error: 'date' };
  const now = localNow();
  const dayOffset = diffDays(now.date, input.date);
  if (dayOffset < 0) return { ok: false, error: 'past' };

  const settings = await getSettings();
  if (dayOffset > settings.booking_window_days) return { ok: false, error: 'date' };

  const service = await getService(Number(input.serviceId));
  if (!service) return { ok: false, error: 'service' };

  const doctor = await getDoctor(Number(input.doctorId));
  if (!doctor) return { ok: false, error: 'doctor' };
  if (!(await doctorOffersService(doctor.id, service.id))) return { ok: false, error: 'doctor' };

  const ranges = await getRanges(doctor.id, weekdayOfISO(input.date));
  if (!ranges.length) return { ok: false, error: 'closed' };

  const start = Number(input.startMin);
  if (!isBookableSlot(start, ranges, settings.slot_minutes)) return { ok: false, error: 'slot' };
  if (dayOffset === 0 && start < minStartFor(input.date, settings.lead_minutes, now)) {
    return { ok: false, error: 'lead' };
  }

  const token = newToken();
  try {
    await q(
      `insert into appointments
         (doctor_id, service_id, appt_date, start_min, end_min, patient_name, patient_phone, patient_email, notes, token)
       values ($1, $2, $3::date, $4, $5, $6, $7, $8, $9, $10)`,
      [doctor.id, service.id, input.date, start, start + settings.slot_minutes, name, phone, email, notes, token],
    );
  } catch (error) {
    const code = (error as { code?: string }).code;
    if (code === '23505') return { ok: false, error: 'conflict' };
    if (code === '23514' || code === '23503') return { ok: false, error: 'slot' };
    throw error;
  }
  return { ok: true, token };
}

export type CancelResult =
  | { ok: true; already: boolean }
  | { ok: false; error: 'notfound' | 'closed' | 'past' };

export async function cancelAppointment(token: string, reason?: string | null): Promise<CancelResult> {
  const row = await q1<{ id: number; status: string; appt_date: string }>(
    `select id, status, appt_date::text as appt_date from appointments where token = $1`,
    [token],
  );
  if (!row) return { ok: false, error: 'notfound' };
  if (row.status === 'cancelled') return { ok: true, already: true };
  if (row.status === 'completed' || row.status === 'no_show') return { ok: false, error: 'closed' };
  if (diffDays(localNow().date, row.appt_date) < 0) return { ok: false, error: 'past' };

  const cleanReason = (reason ?? '').trim().slice(0, 200) || null;
  await q(
    `update appointments
     set status = 'cancelled', cancel_reason = coalesce($2, cancel_reason), updated_at = now()
     where id = $1 and status in ('booked', 'confirmed')`,
    [row.id, cleanReason],
  );
  return { ok: true, already: false };
}

export type StaffAction = 'confirm' | 'cancel' | 'complete' | 'no_show' | 'reopen';

const NEXT_STATUS: Record<StaffAction, string> = {
  confirm: 'confirmed',
  cancel: 'cancelled',
  complete: 'completed',
  no_show: 'no_show',
  reopen: 'booked',
};

export async function applyStaffAction(
  id: number,
  action: StaffAction,
  reason?: string | null,
): Promise<boolean> {
  const status = NEXT_STATUS[action];
  if (!status) return false;
  const cleanReason = (reason ?? '').trim().slice(0, 200) || null;
  const rows = await q<{ id: number }>(
    `update appointments
     set status = $2,
         cancel_reason = case when $2 = 'cancelled' then coalesce($3, cancel_reason) else cancel_reason end,
         updated_at = now()
     where id = $1
     returning id`,
    [id, status, cleanReason],
  );
  return rows.length > 0;
}

/** Free slots for one doctor on one day, ready for the booking screen. */
export async function freeSlots(doctorId: number, dateISO: string) {
  const settings = await getSettings();
  const ranges = await getRanges(doctorId, weekdayOfISO(dateISO));
  const taken = await getTakenStarts(doctorId, dateISO);
  return slotsForDay(ranges, settings.slot_minutes, taken, minStartFor(dateISO, settings.lead_minutes));
}

/* ---------------------------------------------------------------- postponing */

export type PostponeResult =
  | { ok: true; date: string; startMin: number }
  | { ok: false; error: 'notfound' | 'closed' | 'full' };

/**
 * Moves an appointment to the next free slot for the same doctor:
 * later the same day first, then the following days inside the booking window.
 */
export async function postponeAppointment(id: number): Promise<PostponeResult> {
  const { getAppointmentById, getWeekRanges, getTakenInRange } = await import('./data');
  const appointment = await getAppointmentById(Number(id));
  if (!appointment) return { ok: false, error: 'notfound' };
  if (['cancelled', 'completed', 'no_show'].includes(appointment.status)) {
    return { ok: false, error: 'closed' };
  }

  const settings = await getSettings();
  const week = await getWeekRanges(Number(appointment.doctor_id));
  const now = localNow();
  const startDate = appointment.appt_date < now.date ? now.date : appointment.appt_date;
  const lastDate = addDaysISO(now.date, settings.booking_window_days);
  const taken = await getTakenInRange(Number(appointment.doctor_id), startDate, lastDate);

  for (let offset = 0; offset <= settings.booking_window_days; offset += 1) {
    const date = addDaysISO(startDate, offset);
    if (date > lastDate) break;
    const ranges = week[weekdayOfISO(date)] ?? [];
    if (!ranges.length) continue;

    const from =
      date === appointment.appt_date
        ? Number(appointment.start_min) + settings.slot_minutes
        : minStartFor(date, settings.lead_minutes, now);
    const free = slotsForDay(ranges, settings.slot_minutes, taken[date] ?? [], from);
    const slot = free[0];
    if (!slot) continue;

    await q(
      `update appointments
       set appt_date = $2::date, start_min = $3, end_min = $4, updated_at = now(),
           reminder_sent_at = null, status = case when status = 'confirmed' then 'confirmed' else 'booked' end
       where id = $1`,
      [appointment.id, date, slot.start_min, slot.start_min + settings.slot_minutes],
    );
    return { ok: true, date, startMin: slot.start_min };
  }

  return { ok: false, error: 'full' };
}
