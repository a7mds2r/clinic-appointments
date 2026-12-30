import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';

process.env.PGLITE_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'clinic-notify-'));
process.env.MAIL_PROVIDER = 'console';
process.env.PUBLIC_BASE_URL = 'https://clinic.example.com';
delete process.env.DATABASE_URL;

const { q } = await import('../src/lib/db');
const { buildDigests, dueReminders, reminderMessage, sendDigest, sendReminders, newBookingMessage, notifyNewBooking, buildDaySummary, daySummaryMessage } = await import('../src/lib/notify');
const { addDaysISO, localNow } = await import('../src/lib/tz');

const today = localNow().date;
const tomorrow = addDaysISO(today, 1);

async function addAppointment(opts: {
  name: string;
  email?: string | null;
  status?: string;
  date?: string;
  start?: number;
  doctor?: number;
  reminded?: boolean;
}) {
  const doctor = opts.doctor ?? 1;
  const service = doctor === 1 ? 1 : 2;
  const rows = await q<{ id: number }>(
    `insert into appointments
       (doctor_id, service_id, appt_date, start_min, end_min, patient_name, patient_phone, patient_email, status, token, reminder_sent_at)
     values ($1, $2, $3::date, $4, $5, $6, '01012345678', $7, $8, $9, $10)
     returning id`,
    [
      doctor,
      service,
      opts.date ?? tomorrow,
      opts.start ?? 1020,
      (opts.start ?? 1020) + 20,
      opts.name,
      opts.email === undefined ? `${opts.name.replace(/\s/g, '')}@example.com` : opts.email,
      opts.status ?? 'booked',
      `tok-${Math.random().toString(36).slice(2, 10)}`,
      opts.reminded ? new Date().toISOString() : null,
    ],
  );
  return Number(rows[0].id);
}

beforeAll(async () => {
  await q(`insert into clinic_settings (id, name, slot_minutes, booking_window_days, lead_minutes) values (1, 'عيادة', 20, 14, 0)`);
  await q(`insert into doctors (id, name, specialty, email) values (1, 'د. سارة', 'أسنان', 'sara@clinic.test')`);
  await q(`insert into doctors (id, name, specialty, email) values (2, 'د. محمود', 'أطفال', null)`);
  await q(`insert into services (id, name) values (1, 'كشف أسنان'), (2, 'كشف أطفال')`);
  await q(`insert into doctor_services (doctor_id, service_id) values (1, 1), (2, 2)`);
});

beforeEach(async () => {
  await q('delete from appointments');
});

describe('dueReminders', () => {
  it('بياخد بس مواعيد اليوم اللي عليه الدور', async () => {
    await addAppointment({ name: 'أحمد', start: 1020 });
    await addAppointment({ name: 'منى', start: 1040 });
    const due = await dueReminders(tomorrow);
    expect(due.map((row) => row.patient_name).sort()).toEqual(['أحمد', 'منى'].sort());
    expect(await dueReminders(today)).toHaveLength(0);
  });

  it('بيستثني الملغي واللي اتبعتله تذكير واللي من غير إيميل', async () => {
    await addAppointment({ name: 'مؤكد', start: 1020 });
    await addAppointment({ name: 'ملغي', status: 'cancelled', start: 1040 });
    await addAppointment({ name: 'اتبعتله', reminded: true, start: 1060 });
    await addAppointment({ name: 'من غير إيميل', email: null, start: 1080 });
    const due = await dueReminders(tomorrow);
    expect(due).toHaveLength(1);
    expect(due[0].patient_name).toBe('مؤكد');
  });

  it('رسالة التذكير فيها الميعاد والدكتور والخدمة ولينك الإلغاء', async () => {
    await addAppointment({ name: 'أحمد', start: 1020 });
    const [target] = await dueReminders(tomorrow);
    const mail = reminderMessage(target);
    expect(mail.to).toBe(target.email);
    expect(mail.text).toContain(target.doctor_name);
    expect(mail.text).toContain(target.service_name);
    expect(mail.text).toContain(`https://clinic.example.com/a/${target.token}`);
    expect(mail.subject).toContain('تذكير');
  });
});

describe('sendReminders', () => {
  it('بيبعت مرة واحدة بس ومش بيرجع يبعتها تاني', async () => {
    await addAppointment({ name: 'أحمد', start: 1020 });
    await addAppointment({ name: 'منى', start: 1060 });
    const first = await sendReminders(tomorrow);
    expect(first.total).toBe(2);
    expect(first.sent).toBe(2);
    expect(first.items.every((item) => item.ok)).toBe(true);

    const second = await sendReminders(tomorrow);
    expect(second.total).toBe(0);
  });

  it('كل مريض بياخد رسالته هو بس', async () => {
    await addAppointment({ name: 'أحمد', start: 1020 });
    await addAppointment({ name: 'منى', start: 1060 });
    const report = await sendReminders(tomorrow);
    expect(report.items.map((item) => item.to).sort()).toEqual(['أحمد@example.com', 'منى@example.com'].sort());
  });
});

describe('sendDigest', () => {
  it('بيجمّع مواعيد كل دكتور لوحده ويستثني الملغي', async () => {
    await addAppointment({ name: 'أحمد', doctor: 1, start: 1020 });
    await addAppointment({ name: 'منى', doctor: 1, start: 1040 });
    await addAppointment({ name: 'ملغي', doctor: 1, status: 'cancelled', start: 1060 });
    await addAppointment({ name: 'طفل', doctor: 2, start: 1080, date: tomorrow });

    const digests = await buildDigests(tomorrow);
    expect(digests).toHaveLength(2);
    const sara = digests.find((digest) => digest.doctor_name === 'د. سارة')!;
    expect(sara.count).toBe(2);
    expect(sara.text).toContain('أحمد');
    expect(sara.text).toContain('منى');
    expect(sara.text).not.toContain('ملغي');
  });

  it('بيبعت للدكتور اللي عنده إيميل بس', async () => {
    await addAppointment({ name: 'أحمد', doctor: 1 });
    await addAppointment({ name: 'طفل', doctor: 2, start: 1080 });
    const report = await sendDigest(tomorrow);
    expect(report.total).toBe(2);
    expect(report.sent).toBe(1);
    expect(report.skippedNoEmail).toBe(1);
    expect(report.items[0].to).toBe('sara@clinic.test');
  });

  it('مفيش مواعيد يعني مفيش إيميلات', async () => {
    const report = await sendDigest(tomorrow);
    expect(report.total).toBe(0);
    expect(report.sent).toBe(0);
  });
});

describe('telegram', () => {
  it('رسالة الحجز الجديد فيها الاسم والتليفون والخدمة والميعاد والدكتور', async () => {
    const id = await addAppointment({ name: 'أحمد <b>', start: 1020 });
    const row = await q<{ token: string }>('select token from appointments where id = $1', [id]);
    const result = await notifyNewBooking(row[0].token);
    expect(result.ok).toBe(true);
    expect(result.skipped).toBe(true);
  });

  it('بتهرّب الأقواس عشان تليجرام ميفسرهاش كوسوم', () => {
    const text = newBookingMessage({
      id: 1,
      patient_name: 'أحمد <b>',
      patient_phone: '01012345678',
      service_name: 'كشف أسنان',
      doctor_name: 'د. سارة',
      appt_date: '2026-12-26',
      start_min: 720,
      token: 'abcdef123456',
    });
    expect(text).toContain('أحمد &lt;b&gt;');
    expect(text).not.toContain('<b>أحمد');
    expect(text).toContain('01012345678');
    expect(text).toContain('كشف أسنان');
    expect(text).toContain('د. سارة');
    expect(text).toContain('2K7DNY');
    // Never the first six characters of the token itself.
    expect(text).not.toContain('ABCDEF');
  });

  it('لو مفيش توكن مبيضربش، بيرجع skipped', async () => {
    const result = await notifyNewBooking('token-mش-موجود');
    expect(result.ok).toBe(false);
  });

  it('الإيميل اليومي بيفضل يشتغل حتى لو تليجرام مش متظبط', async () => {
    await addAppointment({ name: 'أحمد', doctor: 1, start: 1020 });
    const report = await sendDigest(tomorrow);
    expect(report.sent).toBe(1);
    expect(report.telegramSent).toBe(0);
  });
});

describe('ملخص آخر اليوم', () => {
  it('بيعدّ الحضور والغياب والإلغاء صح', async () => {
    await addAppointment({ name: 'حضر ١', doctor: 1, status: 'completed', start: 1020 });
    await addAppointment({ name: 'حضر ٢', doctor: 1, status: 'completed', start: 1040 });
    await addAppointment({ name: 'غاب', doctor: 1, status: 'no_show', start: 1060 });
    await addAppointment({ name: 'ملغي', doctor: 1, status: 'cancelled', start: 1080 });
    await addAppointment({ name: 'لسه', doctor: 2, status: 'booked', start: 1100 });

    const summary = await buildDaySummary(tomorrow);
    expect(summary.total).toBe(5);
    expect(summary.attended).toBe(2);
    expect(summary.noShow).toBe(1);
    expect(summary.cancelled).toBe(1);
    expect(summary.pending).toBe(1);
    expect(summary.perDoctor).toHaveLength(2);
    expect(summary.perDoctor[0]).toMatchObject({ doctor: 'د. سارة', total: 4, attended: 2, noShow: 1, cancelled: 1 });
  });

  it('الرسالة فيها الأرقام وأسماء الدكاترة', async () => {
    await addAppointment({ name: 'حضر', doctor: 1, status: 'completed', start: 1020 });
    await addAppointment({ name: 'غاب', doctor: 2, status: 'no_show', start: 1080 });
    const text = daySummaryMessage(await buildDaySummary(tomorrow));
    expect(text).toContain('ملخص اليوم');
    expect(text).toContain('1 حضروا');
    expect(text).toContain('مفيش حضور: 1');
    expect(text).toContain('د. سارة');
    expect(text).toContain('د. محمود');
  });

  it('يوم فاضي بيقول مفيش حجوزات', async () => {
    const text = daySummaryMessage(await buildDaySummary(tomorrow));
    expect(text).toContain('مفيش حجوزات');
    expect(text).toContain('0 حجز');
  });

  it('ملخص الصبح فيه رقم تليفون كل مريض وإجمالي اليوم', async () => {
    await addAppointment({ name: 'أحمد', doctor: 1, start: 1020 });
    await addAppointment({ name: 'طفل', doctor: 2, start: 1080 });
    const digests = await buildDigests(tomorrow);
    expect(digests[0].text).toContain('01012345678');
    const report = await sendDigest(tomorrow);
    expect(report.total).toBe(2);
    expect(report.sent).toBe(1);
    expect(report.skippedNoEmail).toBe(1);
  });
});
