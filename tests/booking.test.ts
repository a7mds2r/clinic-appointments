import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';

process.env.PGLITE_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'clinic-booking-'));
delete process.env.DATABASE_URL;

const { q, q1 } = await import('../src/lib/db');
const { applyStaffAction, cancelAppointment, createAppointment, freeSlots } = await import('../src/lib/booking');
const { addDaysISO, localNow, weekdayOfISO } = await import('../src/lib/tz');

const START = 1020; // 17:00
const FRIDAY = 5;

const today = localNow().date;
const tomorrow = addDaysISO(today, 1);

function dateWithWeekday(target: number): string {
  for (let index = 0; index < 14; index += 1) {
    const candidate = addDaysISO(tomorrow, index);
    if (weekdayOfISO(candidate) === target) return candidate;
  }
  throw new Error(`no ${target} inside the window`);
}

const openDate = dateWithWeekday(weekdayOfISO(tomorrow) === FRIDAY ? 6 : weekdayOfISO(tomorrow));
const fridayDate = dateWithWeekday(FRIDAY);

const base = {
  serviceId: 1,
  doctorId: 1,
  date: openDate,
  startMin: START,
  name: 'أحمد محمد علي',
  phone: '01012345678',
};

beforeAll(async () => {
  await q(`insert into clinic_settings (id, name, slot_minutes, booking_window_days, lead_minutes)
           values (1, 'عيادة تجربة', 20, 14, 0)`);
  await q(`insert into doctors (id, name, specialty) values (1, 'د. تجربة', 'أسنان')`);
  await q(`insert into services (id, name) values (1, 'كشف'), (2, 'خدمة تانية')`);
  await q(`insert into doctor_services (doctor_id, service_id) values (1, 1)`);
  for (const weekday of [0, 1, 2, 3, 4, 6]) {
    await q(`insert into doctor_schedule (doctor_id, weekday, start_min, end_min) values (1, $1, 1020, 1260)`, [weekday]);
  }
});

beforeEach(async () => {
  await q('delete from appointments');
});

describe('createAppointment', () => {
  it('بيحجز ميعاد فاضي', async () => {
    const result = await createAppointment(base);
    expect(result.ok).toBe(true);
    if (result.ok) {
      const row = await q1<{ status: string; end_min: number; patient_phone: string }>(
        'select status, end_min, patient_phone from appointments where token = $1',
        [result.token],
      );
      expect(row?.status).toBe('booked');
      expect(Number(row?.end_min)).toBe(START + 20);
      expect(row?.patient_phone).toBe('01012345678');
    }
  });

  it('بيشيل الميعاد من الفاضي بعد الحجز', async () => {
    const before = await freeSlots(1, openDate);
    expect(before.map((slot) => slot.start_min)).toContain(START);
    await createAppointment(base);
    const after = await freeSlots(1, openDate);
    expect(after.map((slot) => slot.start_min)).not.toContain(START);
  });

  it('مينفعش يحجز نفس الميعاد مرتين', async () => {
    const first = await createAppointment(base);
    const second = await createAppointment(base);
    expect(first.ok).toBe(true);
    expect(second).toEqual({ ok: false, error: 'conflict' });
  });

  it('الحجز المتزامن بيسيب ميعاد واحد بس', async () => {
    const results = await Promise.all(
      Array.from({ length: 5 }, (_, index) =>
        createAppointment({ ...base, name: `مريض رقم ${index}` }),
      ),
    );
    const won = results.filter((result) => result.ok);
    const lost = results.filter((result) => !result.ok && result.error === 'conflict');
    expect(won).toHaveLength(1);
    expect(lost).toHaveLength(4);
  });

  it('بيرفض يوم فات', async () => {
    const result = await createAppointment({ ...base, date: addDaysISO(today, -1) });
    expect(result).toEqual({ ok: false, error: 'past' });
  });

  it('بيرفض يوم بره نافذة الحجز', async () => {
    const result = await createAppointment({ ...base, date: addDaysISO(today, 30) });
    expect(result).toEqual({ ok: false, error: 'date' });
  });

  it('بيرفض يوم العيادة مقفولة فيه', async () => {
    const result = await createAppointment({ ...base, date: fridayDate });
    expect(result).toEqual({ ok: false, error: 'closed' });
  });

  it('بيرفض ميعاد مش على الشبكة', async () => {
    const result = await createAppointment({ ...base, startMin: START + 5 });
    expect(result).toEqual({ ok: false, error: 'slot' });
  });

  it('بيرفض ميعاد قبل الفتح', async () => {
    const result = await createAppointment({ ...base, startMin: 900 });
    expect(result).toEqual({ ok: false, error: 'slot' });
  });

  it('بيرفض ميعاد بيخلص بعد القفل', async () => {
    const result = await createAppointment({ ...base, startMin: 1250 });
    expect(result).toEqual({ ok: false, error: 'slot' });
  });

  it('بيرفض رقم تليفون غلط', async () => {
    const result = await createAppointment({ ...base, phone: '12345' });
    expect(result).toEqual({ ok: false, error: 'phone' });
  });

  it('بيرفض اسم قصير', async () => {
    const result = await createAppointment({ ...base, name: 'أح' });
    expect(result).toEqual({ ok: false, error: 'name' });
  });

  it('بيرفض خدمة الدكتور مش بيقدمها', async () => {
    const result = await createAppointment({ ...base, serviceId: 2 });
    expect(result).toEqual({ ok: false, error: 'doctor' });
  });

  it('بيرفض دكتور مش موجود', async () => {
    const result = await createAppointment({ ...base, doctorId: 99 });
    expect(result).toEqual({ ok: false, error: 'doctor' });
  });

  it('بيحفظ إيميل المريض', async () => {
    const result = await createAppointment({ ...base, email: 'Test@Example.com' });
    expect(result.ok).toBe(true);
    if (result.ok) {
      const row = await q1<{ patient_email: string }>('select patient_email from appointments where token = $1', [result.token]);
      expect(row?.patient_email).toBe('test@example.com');
    }
  });

  it('بيرفض إيميل غلط', async () => {
    expect(await createAppointment({ ...base, email: 'not-an-email' })).toEqual({ ok: false, error: 'email' });
  });

  it('بيقبل من غير إيميل', async () => {
    const result = await createAppointment({ ...base, email: '' });
    expect(result.ok).toBe(true);
    if (result.ok) {
      const row = await q1<{ patient_email: string | null }>('select patient_email from appointments where token = $1', [result.token]);
      expect(row?.patient_email).toBeNull();
    }
  });

  it('بيحفظ الملاحظات وبيقصّها', async () => {
    const notes = 'م'.repeat(600);
    const result = await createAppointment({ ...base, notes });
    expect(result.ok).toBe(true);
    if (result.ok) {
      const row = await q1<{ notes: string }>('select notes from appointments where token = $1', [result.token]);
      expect(row?.notes).toHaveLength(500);
    }
  });
});

describe('cancelAppointment', () => {
  it('الإلغاء بيرجّع الميعاد متاح', async () => {
    const booked = await createAppointment(base);
    expect(booked.ok).toBe(true);
    if (!booked.ok) return;

    const cancelled = await cancelAppointment(booked.token, 'ظرف طارئ');
    expect(cancelled).toEqual({ ok: true, already: false });

    const free = await freeSlots(1, openDate);
    expect(free.map((slot) => slot.start_min)).toContain(START);

    const rebooked = await createAppointment({ ...base, name: 'مريض تاني' });
    expect(rebooked.ok).toBe(true);
  });

  it('الإلغاء مرتين مينفعش يضرب إيرور', async () => {
    const booked = await createAppointment(base);
    if (!booked.ok) throw new Error('booking failed');
    await cancelAppointment(booked.token);
    expect(await cancelAppointment(booked.token)).toEqual({ ok: true, already: true });
  });

  it('مينفعش يلغي حجز مش موجود', async () => {
    expect(await cancelAppointment('nope')).toEqual({ ok: false, error: 'notfound' });
  });

  it('مينفعش يلغي حجز خلص', async () => {
    const booked = await createAppointment(base);
    if (!booked.ok) throw new Error('booking failed');
    const row = await q1<{ id: number }>('select id from appointments where token = $1', [booked.token]);
    await applyStaffAction(Number(row?.id), 'complete');
    expect(await cancelAppointment(booked.token)).toEqual({ ok: false, error: 'closed' });
  });
});

describe('applyStaffAction', () => {
  it('التأكيد بيغير الحالة والميعاد بيفضل محجوز', async () => {
    const booked = await createAppointment(base);
    if (!booked.ok) throw new Error('booking failed');
    const row = await q1<{ id: number }>('select id from appointments where token = $1', [booked.token]);
    expect(await applyStaffAction(Number(row?.id), 'confirm')).toBe(true);

    const after = await q1<{ status: string }>('select status from appointments where token = $1', [booked.token]);
    expect(after?.status).toBe('confirmed');

    const free = await freeSlots(1, openDate);
    expect(free.map((slot) => slot.start_min)).not.toContain(START);
  });

  it('إلغاء العيادة بيفضّي الميعاد', async () => {
    const booked = await createAppointment(base);
    if (!booked.ok) throw new Error('booking failed');
    const row = await q1<{ id: number }>('select id from appointments where token = $1', [booked.token]);
    await applyStaffAction(Number(row?.id), 'cancel', 'الدكتور سافر');

    const free = await freeSlots(1, openDate);
    expect(free.map((slot) => slot.start_min)).toContain(START);

    const stored = await q1<{ status: string; cancel_reason: string }>(
      'select status, cancel_reason from appointments where token = $1',
      [booked.token],
    );
    expect(stored?.status).toBe('cancelled');
    expect(stored?.cancel_reason).toBe('الدكتور سافر');
  });
});
