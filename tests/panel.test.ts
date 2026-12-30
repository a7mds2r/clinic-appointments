import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';

process.env.PGLITE_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'clinic-panel-'));
delete process.env.DATABASE_URL;
delete process.env.TELEGRAM_BOT_TOKEN;
delete process.env.TELEGRAM_CHAT_ID;

const { q, q1 } = await import('../src/lib/db');
const { createAppointment, postponeAppointment, applyStaffAction, runStaffAction, moveAppointment, freeSlotsForPostpone } =
  await import('../src/lib/booking');
const { appointmentHistory } = await import('../src/lib/audit');
const { panelButtons } = await import('../src/lib/panel');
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
  await q('delete from appointment_events');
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

describe('رسالة الإشعار', () => {
  const appt = {
    id: 42,
    patient_name: 'أحمد <السيد>',
    patient_phone: '01098765432',
    service_name: 'كشف أسنان',
    doctor_name: 'د. سارة',
    appt_date: openDate,
    start_min: 1020,
    token: 'abcdef123456',
  };

  it('الأزرار فيها id بس ومفيش أي بيانات شخصية', () => {
    const buttons = bookingButtons(appt);
    const callbacks = buttons.flat().filter((b) => b.callback_data).map((b) => b.callback_data!);
    expect(callbacks).toEqual(['a:confirm:42', 'a:postpone:42', 'a:cancel:42']);
    for (const data of callbacks) {
      expect(data).not.toContain('01098765432');
      expect(data).not.toContain('أحمد');
      expect(data.length).toBeLessThan(64);
    }
  });

  it('السطر الأول فيه نوع الحدث واليوم والساعة، والتاني فيه الاسم والخدمة', () => {
    const text = newBookingMessage(appt);
    const [first, second] = text.split('\n');
    expect(first).toContain('🟢 حجز جديد');
    expect(first).toContain('5:00 م');
    expect(second).toContain('أحمد &lt;السيد&gt;');
    expect(second).toContain('كشف أسنان');
  });

  it('الموبايل ورقم الحجز بين <code> عشان يتنسخوا بلمسة', () => {
    const text = newBookingMessage(appt);
    expect(text).toContain('<code>01098765432</code>');
    // The reference is a hash of the token, not a slice of it: a reference gets
    // read out loud and forwarded, the token is the patient's key to the page.
    expect(text).toContain('<code>2K7DNY</code>');
    expect(text).not.toContain(`<code>${appt.token.slice(0, 6).toUpperCase()}</code>`);
  });

  it('ملاحظة المريض بتظهر في blockquote، ولو مفيش ملاحظة الجزء ده بيختفي', () => {
    expect(newBookingMessage(appt)).not.toContain('<blockquote>');
    const withNote = newBookingMessage({ ...appt, notes: 'بياكل دوا ضغط' });
    expect(withNote).toContain('<blockquote>');
    expect(withNote).toContain('بياكل دوا ضغط');
  });

  it('بعد التأكيد بيختفي زر التأكيد ويفضل تأجيل وإلغاء وواتساب', () => {
    const buttons = panelButtons({ ...appt, status: 'confirmed' });
    const callbacks = buttons.flat().filter((b) => b.callback_data).map((b) => b.callback_data!);
    expect(callbacks).toEqual(['a:postpone:42', 'a:cancel:42']);
    expect(buttons.flat().some((b) => b.url?.includes('wa.me'))).toBe(true);
  });

  it('الحجز الملغي مالوش أزرار تحكم، بس واتساب برسالة جاهزة', () => {
    const buttons = panelButtons({ ...appt, status: 'cancelled' });
    const callbacks = buttons.flat().filter((b) => b.callback_data).map((b) => b.callback_data!);
    expect(callbacks).toEqual(['a:refresh:42']);
    const url = buttons.flat().find((b) => b.url)?.url ?? '';
    expect(url).toContain('https://wa.me/201098765432?text=');
    expect(decodeURIComponent(url)).toContain('اتلغى');
  });

  it('التأجيل بيعرض أزرار المواعيد الحقيقية الفاضية', async () => {
    const booked = await createAppointment(base);
    if (!booked.ok) throw new Error('booking failed');
    const row = await q1<{ id: number }>('select id from appointments where token = $1', [booked.token]);
    const slots = await freeSlotsForPostpone(Number(row?.id), 4);
    expect(slots.length).toBe(4);
    expect(slots[0]).toEqual({ date: openDate, startMin: 1040 });
    const buttons = panelButtons({ ...appt, id: Number(row?.id) }, { slots });
    const first = buttons[0][0];
    expect(first.callback_data).toBe(`p:${Number(row?.id)}:${openDate}:1040`);
  });
});

describe('سجل الحركات', () => {
  it('التأكيد بيتسجل بالحالة القديمة والجديدة والمنفّذ والوقت', async () => {
    const booked = await createAppointment(base);
    if (!booked.ok) throw new Error('booking failed');
    const row = await q1<{ id: number }>('select id from appointments where token = $1', [booked.token]);
    const id = Number(row?.id);

    const result = await runStaffAction(id, 'confirm', {
      actor: { kind: 'doctor', chatId: '984791170', name: 'أحمد' },
    });
    expect(result.ok).toBe(true);

    const events = await appointmentHistory(id);
    const confirmEvent = events.find((event) => event.action === 'confirm');
    expect(confirmEvent?.from_status).toBe('booked');
    expect(confirmEvent?.to_status).toBe('confirmed');
    expect(confirmEvent?.actor_kind).toBe('doctor');
    expect(confirmEvent?.actor_chat_id).toBe('984791170');
    expect(confirmEvent?.actor_name).toBe('أحمد');
    expect(confirmEvent?.created_at).toBeTruthy();
    expect(events.some((event) => event.action === 'booked')).toBe(true);
  });

  it('لو الحجز اتأكد من الموقع الأول، تليجرام مبيعملش حاجة وبيقول الحالة الحالية', async () => {
    const booked = await createAppointment(base);
    if (!booked.ok) throw new Error('booking failed');
    const row = await q1<{ id: number }>('select id from appointments where token = $1', [booked.token]);
    const id = Number(row?.id);
    expect(await applyStaffAction(id, 'confirm')).toBe(true);

    const second = await runStaffAction(id, 'confirm', { actor: { kind: 'doctor', chatId: '1', name: 'دكتور' } });
    expect(second).toEqual({ ok: false, error: 'unchanged', appointment: expect.objectContaining({ status: 'confirmed' }) });

    const events = await appointmentHistory(id);
    // No second write, so no second log line: the no-op left the record alone.
    expect(events.filter((event) => event.action === 'confirm').length).toBe(1);
  });

  it('مينفعش يأكد حجز ملغي', async () => {
    const booked = await createAppointment(base);
    if (!booked.ok) throw new Error('booking failed');
    const row = await q1<{ id: number }>('select id from appointments where token = $1', [booked.token]);
    const id = Number(row?.id);
    await applyStaffAction(id, 'cancel', 'اختبار');
    const result = await runStaffAction(id, 'confirm');
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toBe('closed');
  });

  it('الحجز اللي مش موجود مبيتنفعش يبان كإنه اتأكد', async () => {
    const result = await runStaffAction(999999, 'confirm');
    expect(result).toEqual({ ok: false, error: 'notfound' });
  });
});

describe('التأجيل في transaction واحدة', () => {
  it('بيفضي الميعاد القديم ويحجز الجديد', async () => {
    const booked = await createAppointment(base);
    if (!booked.ok) throw new Error('booking failed');
    const row = await q1<{ id: number }>('select id from appointments where token = $1', [booked.token]);
    const id = Number(row?.id);

    const moved = await moveAppointment(id, openDate, 1100, { actor: { kind: 'doctor', chatId: '1', name: 'دكتور' } });
    expect(moved.ok).toBe(true);

    const after = await q1<{ start_min: number; status: string }>('select start_min, status from appointments where id = $1', [id]);
    expect(Number(after?.start_min)).toBe(1100);

    const oldSlot = await createAppointment({ ...base, startMin: 1020, name: 'مريض جديد', phone: '01111111111' });
    expect(oldSlot.ok).toBe(true);

    const events = await appointmentHistory(id);
    const moveEvent = events.find((event) => event.action === 'postpone');
    expect(moveEvent?.from_start).toBe(1020);
    expect(moveEvent?.to_start).toBe(1100);
  });

  it('مبيروحش لميعاد محجوز', async () => {
    const first = await createAppointment(base);
    const second = await createAppointment({ ...base, startMin: 1040, name: 'تاني', phone: '01111111111' });
    if (!first.ok || !second.ok) throw new Error('booking failed');
    const row = await q1<{ id: number }>('select id from appointments where token = $1', [first.token]);
    const result = await moveAppointment(Number(row?.id), openDate, 1040);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toBe('busy');
    const unchanged = await q1<{ start_min: number }>('select start_min from appointments where id = $1', [Number(row?.id)]);
    expect(Number(unchanged?.start_min)).toBe(1020);
  });
});
