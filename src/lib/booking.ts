import crypto from 'node:crypto';
import { q, q1, withTx } from './db';
import { bookingRef } from './ref';
import { auditIn } from './audit';
import type { Actor, SlotChoice } from './panel';
import type { Appointment } from './data';
import {
  doctorOffersService,
  getAppointmentById,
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

// The clinic-facing reference lives in ./ref: it must not be a slice of the token.
export { bookingRef };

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
    await withTx(async (tx) => {
      const rows = await tx.query<{ id: number }>(
        `insert into appointments
           (doctor_id, service_id, appt_date, start_min, end_min, patient_name, patient_phone, patient_email, notes, token)
         values ($1, $2, $3::date, $4, $5, $6, $7, $8, $9, $10)
         returning id`,
        [doctor.id, service.id, input.date, start, start + settings.slot_minutes, name, phone, email, notes, token],
      );
      const id = Number(rows[0]?.id ?? 0);
      if (id) {
        await auditIn(tx, {
          appointmentId: id,
          ref: bookingRef(token),
          action: 'booked',
          toStatus: 'booked',
          toDate: input.date,
          toStart: start,
          actor: { kind: 'site', name: 'الموقع' },
        });
      }
    });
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
  await withTx(async (tx) => {
    const updated = await tx.query<{ id: number }>(
      `update appointments
       set status = 'cancelled', cancel_reason = coalesce($2, cancel_reason), updated_at = now()
       where id = $1 and status in ('booked', 'confirmed')
       returning id`,
      [row.id, cleanReason],
    );
    if (!updated.length) return;
    await auditIn(tx, {
      appointmentId: row.id,
      action: 'cancel',
      fromStatus: row.status,
      toStatus: 'cancelled',
      fromDate: row.appt_date,
      toDate: row.appt_date,
      reason: cleanReason,
      actor: { kind: 'site', name: 'الموقع' },
    });
  });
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

export type StaffOutcome =
  | { ok: true; appointment: Appointment; previous: { status: string; date: string; startMin: number } }
  | {
      ok: false;
      error: 'notfound' | 'closed' | 'unchanged' | 'write_failed' | 'conflict';
      appointment?: Appointment;
    };

/**
 * The one path a staff action takes, whether it came from the site or from the
 * Telegram panel: check the current state, write it, log it, all in one
 * transaction. A failure never looks like success.
 */
export async function runStaffAction(
  id: number,
  action: StaffAction,
  options: { reason?: string | null; actor?: Actor | null } = {},
): Promise<StaffOutcome> {
  const status = NEXT_STATUS[action];
  if (!status) return { ok: false, error: 'unchanged' };
  const cleanReason = (options.reason ?? '').trim().slice(0, 200) || null;

  try {
    const current = await getAppointmentById(Number(id));
    if (!current) return { ok: false, error: 'notfound' };
    if (current.status === status) return { ok: false, error: 'unchanged', appointment: current };
    // A finished booking is closed to every change except "إرجاع", which puts it
    // back on the day - that is the whole point of the button.
    const finished = ['cancelled', 'completed', 'no_show'].includes(current.status);
    if (finished && action !== 'reopen') {
      return { ok: false, error: 'closed', appointment: current };
    }

    await withTx(async (tx) => {
      const rows = await tx.query<{ id: number }>(
        `update appointments
         set status = $2,
             cancel_reason = case when $2 = 'cancelled' then coalesce($3, cancel_reason) else cancel_reason end,
             updated_at = now()
         where id = $1 and status = $4
         returning id`,
        [current.id, status, cleanReason, current.status],
      );
      if (!rows.length) throw new Error('conflict');
      await auditIn(tx, {
        appointmentId: current.id,
        ref: bookingRef(current.token),
        action: action === 'confirm' ? 'confirm' : action === 'cancel' ? 'cancel' : 'status',
        fromStatus: current.status,
        toStatus: status,
        fromDate: current.appt_date,
        fromStart: Number(current.start_min),
        toDate: current.appt_date,
        toStart: Number(current.start_min),
        reason: cleanReason,
        actor: options.actor ?? { kind: 'system' },
      });
    });

    const updated = await getAppointmentById(Number(id));
    if (!updated) return { ok: false, error: 'notfound' };
    return {
      ok: true,
      appointment: updated,
      previous: { status: current.status, date: current.appt_date, startMin: Number(current.start_min) },
    };
  } catch (error) {
    // Reopening a booking whose slot was taken again: say so, do not pretend it worked.
    if ((error as { code?: string }).code === '23505') {
      return { ok: false, error: 'conflict' };
    }
    if ((error as Error).message === 'conflict') {
      const latest = await getAppointmentById(Number(id)).catch(() => null);
      if (!latest) return { ok: false, error: 'notfound' };
      return { ok: false, error: latest.status === status ? 'unchanged' : 'closed', appointment: latest };
    }
    return { ok: false, error: 'write_failed' };
  }
}

/** Site-side helper: same path, boolean answer. */
export async function applyStaffAction(
  id: number,
  action: StaffAction,
  reason?: string | null,
): Promise<boolean> {
  const result = await runStaffAction(id, action, { reason, actor: { kind: 'site', name: 'الموقع' } });
  return result.ok;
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
  | { ok: false; error: 'notfound' | 'closed' | 'full' | 'busy' | 'past' | 'write_failed' };

/**
 * The slots the panel may offer for a postpone: real free slots from the
 * database only, never a made-up grid.
 */
export async function freeSlotsForPostpone(id: number, limit = 6): Promise<SlotChoice[]> {
  const { getWeekRanges, getTakenInRange } = await import('./data');
  const appointment = await getAppointmentById(Number(id));
  if (!appointment) return [];
  if (['cancelled', 'completed', 'no_show'].includes(appointment.status)) return [];

  const settings = await getSettings();
  const week = await getWeekRanges(Number(appointment.doctor_id));
  const now = localNow();
  const startDate = appointment.appt_date < now.date ? now.date : appointment.appt_date;
  const lastDate = addDaysISO(now.date, settings.booking_window_days);
  const taken = await getTakenInRange(Number(appointment.doctor_id), startDate, lastDate);

  const out: SlotChoice[] = [];
  for (let offset = 0; offset <= settings.booking_window_days && out.length < limit; offset += 1) {
    const date = addDaysISO(startDate, offset);
    if (date > lastDate) break;
    const ranges = week[weekdayOfISO(date)] ?? [];
    if (!ranges.length) continue;
    const from =
      date === appointment.appt_date
        ? Number(appointment.start_min) + settings.slot_minutes
        : minStartFor(date, settings.lead_minutes, now);
    for (const slot of slotsForDay(ranges, settings.slot_minutes, taken[date] ?? [], from)) {
      out.push({ date, startMin: slot.start_min });
      if (out.length >= limit) break;
    }
  }
  return out;
}

export type MoveResult =
  | { ok: true; appointment: Appointment; previous: { date: string; startMin: number } }
  | { ok: false; error: 'notfound' | 'closed' | 'busy' | 'past' | 'write_failed'; appointment?: Appointment };

/**
 * Moves one booking to a chosen slot. The old slot is released and the new one
 * taken inside one transaction, with the appointment row locked, so two people
 * cannot end up in the same slot.
 */
export async function moveAppointment(
  id: number,
  dateISO: string,
  startMin: number,
  options: { actor?: Actor | null } = {},
): Promise<MoveResult> {
  const start = Number(startMin);
  if (!isISODate(dateISO) || !Number.isInteger(start) || start < 0 || start > 24 * 60) {
    return { ok: false, error: 'notfound' };
  }

  try {
    const current = await getAppointmentById(Number(id));
    if (!current) return { ok: false, error: 'notfound' };
    if (['cancelled', 'completed', 'no_show'].includes(current.status)) {
      return { ok: false, error: 'closed', appointment: current };
    }
    if (diffDays(localNow().date, dateISO) < 0) return { ok: false, error: 'past', appointment: current };

    const settings = await getSettings();
    const moved = await withTx(async (tx) => {
      const locked = await tx.query<{ id: number }>(`select id from appointments where id = $1 for update`, [current.id]);
      if (!locked.length) return { busy: false, gone: true };
      const clash = await tx.query<{ id: number }>(
        `select id from appointments
         where doctor_id = $1 and appt_date = $2::date and start_min = $3
           and status <> 'cancelled' and id <> $4`,
        [current.doctor_id, dateISO, start, current.id],
      );
      if (clash.length) return { busy: true, gone: false };

      const nextStatus = current.status === 'confirmed' ? 'confirmed' : 'booked';
      await tx.query(
        `update appointments
         set appt_date = $2::date, start_min = $3, end_min = $4, status = $5,
             reminder_sent_at = null, updated_at = now()
         where id = $1`,
        [current.id, dateISO, start, start + settings.slot_minutes, nextStatus],
      );
      await auditIn(tx, {
        appointmentId: current.id,
        ref: bookingRef(current.token),
        action: 'postpone',
        fromStatus: current.status,
        toStatus: nextStatus,
        fromDate: current.appt_date,
        fromStart: Number(current.start_min),
        toDate: dateISO,
        toStart: start,
        actor: options.actor ?? { kind: 'system' },
      });
      return { busy: false, gone: false };
    });

    if (moved.gone) return { ok: false, error: 'notfound' };
    if (moved.busy) return { ok: false, error: 'busy', appointment: current };

    const updated = await getAppointmentById(Number(id));
    if (!updated) return { ok: false, error: 'notfound' };
    return { ok: true, appointment: updated, previous: { date: current.appt_date, startMin: Number(current.start_min) } };
  } catch (error) {
    if ((error as { code?: string }).code === '23505') return { ok: false, error: 'busy' };
    return { ok: false, error: 'write_failed' };
  }
}

/** Next free slot, one tap: kept for the simple "just move it" path. */
export async function postponeAppointment(id: number): Promise<PostponeResult> {
  const slots = await freeSlotsForPostpone(id, 1);
  const slot = slots[0];
  if (!slot) {
    const appointment = await getAppointmentById(Number(id));
    if (!appointment) return { ok: false, error: 'notfound' };
    if (['cancelled', 'completed', 'no_show'].includes(appointment.status)) return { ok: false, error: 'closed' };
    return { ok: false, error: 'full' };
  }
  const result = await moveAppointment(Number(id), slot.date, slot.startMin);
  if (result.ok) return { ok: true, date: slot.date, startMin: slot.startMin };
  return { ok: false, error: result.error === 'busy' ? 'busy' : result.error === 'write_failed' ? 'write_failed' : result.error };
}
