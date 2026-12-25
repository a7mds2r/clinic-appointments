import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';

process.env.PGLITE_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'clinic-panel-'));
delete process.env.DATABASE_URL;
delete process.env.TELEGRAM_BOT_TOKEN;
delete process.env.TELEGRAM_CHAT_ID;

const { q, q1 } = await import('../src/lib/db');
const { createAppointment, postponeAppointment, applyStaffAction } = await import('../src/lib/booking');
const { checkBookingLimits, recordBookingAttempt } = await import('../src/lib/limits');
const { bookingButtons, newBookingMessage } = await import('../src/lib/notify');
const { addDaysISO, localNow, weekdayOfISO } = await import('../src/lib/tz');

const tomorrow = addDaysISO(localNow().date, 1);
const openDate = weekdayOfISO(tomorrow) === 5 ? addDaysISO(tomorrow, 1) : tomorrow;
const base = { serviceId: 1, doctorId: 1, date: openDate, startMin: 1020, name: 'أحمد محمد', phone: '01012345678' };

beforeAll(async () => {
  await q(`insert into clinic_settings (id, name, slot_minutes, booking_window_days, lead_minutes) values (1, 'عيادة', 20, 14, 0)`);
  await q(`insert into doctors (id, name, specialty) values (1, 'د. سارة', 'أسنان')`);
  await q(`insert into services (id, name) values (1, 'كشف')`);
  await q(`insert into doctor_services (doctor_id, service_id) values (1, 1)`);
  for (const weekday of [0, 1, 2, 3, 4, 6]) {
    await q(`insert into doctor_schedule (doctor_id, weekday, start_min, end_min) values (1, $1, 1020, 1260)`, [weekday]);
  }
});

beforeEach(async () => {
  await q('delete from appointments');
  await q('delete from booking_attempts');
});

describe('تأجيل الميعاد', () => {
  it('بينقل الحجز لأول ميعاد فاضي بعده', async () => {
    const booked = await createAppointment(base);
    if (!booked.ok) throw new Error('booking failed');
    const row = await q1<{ id: number }>('select id from appointments where token = $1', [booked.token]);

    const moved = await postponeAppointment(Number(row?.id));
    expect(moved.ok).toBe(true);
    if (moved.ok) expect(moved.startMin).toBe(1040);

    const after = await q1<{ start_min: number }>('select start_min from appointments where id = $1', [Number(row?.id)]);
    expect(Number(after?.start_min)).toBe(1040);
  });

  it('بينقل لليوم اللي بعده لو اليوم اتملى', async () => {
    const first = await createAppointment({ ...base, startMin: 1240, name: 'آخر ميعاد' });
    if (!first.ok) throw new Error('booking failed');
    const row = await q1<{ id: number }>('select id from appointments where token = $1', [first.token]);
    const moved = await postponeAppointment(Number(row?.id));
    expect(moved.ok).toBe(true);
    if (moved.ok) expect(moved.date > openDate).toBe(true);
  });

  it('مينفعش يأجل حجز ملغي', async () => {
    const booked = await createAppointment(base);
    if (!booked.ok) throw new Error('booking failed');
    const row = await q1<{ id: number }>('select id from appointments where token = $1', [booked.token]);
    await applyStaffAction(Number(row?.id), 'cancel', 'اختبار');
    expect(await postponeAppointment(Number(row?.id))).toEqual({ ok: false, error: 'closed' });
  });
});

describe('حدود الحجز', () => {
  it('بيمنع أكتر من ٣ حجوزات مفتوحة لنفس الرقم', async () => {
    for (const start of [1020, 1040, 1060]) {
      const result = await createAppointment({ ...base, startMin: start });
      expect(result.ok).toBe(true);
    }
    expect(await checkBookingLimits('1.2.3.4', '01012345678')).toBe('too_many_phone');
    expect(await checkBookingLimits('1.2.3.4', '01111111111')).toBe('ok');
  });

  it('بيمنع نفس العنوان بعد ٦ محاولات في الساعة', async () => {
    for (let i = 0; i < 6; i += 1) await recordBookingAttempt('9.9.9.9', '01012345678');
    expect(await checkBookingLimits('9.9.9.9', '01012345678')).toBe('too_many_ip');
    expect(await checkBookingLimits('8.8.8.8', '01012345678')).toBe('ok');
  });
});

describe('أزرار الإشعار', () => {
  it('الأزرار فيها id بس ومفيش أي بيانات شخصية', () => {
    const buttons = bookingButtons({
      id: 42,
      patient_name: 'أحمد',
      patient_phone: '01012345678',
      service_name: 'كشف',
      doctor_name: 'د. سارة',
      appt_date: openDate,
      start_min: 1020,
      token: 'abcdef123456',
    });
    const callbacks = buttons.flat().filter((b) => b.callback_data).map((b) => b.callback_data!);
    expect(callbacks).toEqual(['a:confirm:42', 'a:postpone:42', 'a:cancel:42']);
    for (const data of callbacks) {
      expect(data).not.toContain('01012345678');
      expect(data).not.toContain('أحمد');
      expect(data.length).toBeLessThan(64);
    }
  });

  it('السطر الأول فيه الاسم والوقت', () => {
    const text = newBookingMessage({
      id: 1,
      patient_name: 'أحمد السيد',
      patient_phone: '01098765432',
      service_name: 'كشف أسنان',
      doctor_name: 'د. سارة',
      appt_date: openDate,
      start_min: 1020,
      token: 'abcdef123456',
    });
    const firstLine = text.split('\n')[0];
    expect(firstLine).toContain('أحمد السيد');
    expect(firstLine).toContain('5:00 م');
  });
});
