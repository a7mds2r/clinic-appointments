import { q } from './db';
import { sendMail, type MailResult } from './mail';
import { escapeHtml, sendTelegram, type TelegramResult } from './telegram';
import { getAppointmentByToken } from './data';
import { formatDateLong, formatTime } from './tz';

export function baseUrl(): string {
  return (process.env.PUBLIC_BASE_URL || 'http://localhost:3000').replace(/\/$/, '');
}

export type ReminderTarget = {
  id: number;
  token: string;
  email: string;
  patient_name: string;
  doctor_name: string;
  service_name: string;
  appt_date: string;
  start_min: number;
};

/** Appointments on that day that still need a reminder: booked, has an email, not sent yet. */
export async function dueReminders(dateISO: string): Promise<ReminderTarget[]> {
  return q<ReminderTarget>(
    `select a.id, a.token, a.patient_email as email, a.patient_name,
            d.name as doctor_name, s.name as service_name,
            a.appt_date::text as appt_date, a.start_min
     from appointments a
     join doctors d on d.id = a.doctor_id
     join services s on s.id = a.service_id
     where a.appt_date = $1::date
       and a.status in ('booked', 'confirmed')
       and a.patient_email is not null
       and a.reminder_sent_at is null
     order by a.start_min`,
    [dateISO],
  );
}

export function reminderMessage(target: ReminderTarget) {
  const when = `${formatDateLong(target.appt_date)} الساعة ${formatTime(Number(target.start_min))}`;
  const link = `${baseUrl()}/a/${target.token}`;
  return {
    to: target.email,
    subject: `تذكير بميعادك: ${when}`,
    text: [
      `مرحبًا ${target.patient_name}،`,
      '',
      `فاكرينك بميعادك في العيادة: ${when}.`,
      `الخدمة: ${target.service_name}`,
      `الدكتور: ${target.doctor_name}`,
      '',
      'لو الميعاد مش مناسب، تقدر تلغيه من اللينك ده:',
      link,
      '',
      'لو محتاج تغيّره، كلم العيادة.',
    ].join('\n'),
  };
}

export type SendReport = {
  date: string;
  total: number;
  sent: number;
  failed: number;
  items: { id: number; to: string; ok: boolean; error?: string }[];
};

export async function sendReminders(dateISO: string): Promise<SendReport> {
  const targets = await dueReminders(dateISO);
  const items: SendReport['items'] = [];
  for (const target of targets) {
    const result: MailResult = await sendMail(reminderMessage(target));
    if (result.ok) {
      await q(`update appointments set reminder_sent_at = now() where id = $1`, [target.id]);
    }
    items.push({ id: target.id, to: target.email, ok: result.ok, error: result.error });
  }
  return {
    date: dateISO,
    total: targets.length,
    sent: items.filter((item) => item.ok).length,
    failed: items.filter((item) => !item.ok).length,
    items,
  };
}

export type DoctorDigest = {
  doctor_id: number;
  doctor_name: string;
  email: string;
  subject: string;
  text: string;
  count: number;
};

type DigestRow = {
  doctor_id: number;
  doctor_name: string;
  email: string | null;
  patient_name: string;
  patient_phone: string;
  service_name: string;
  start_min: number;
  status: string;
};

export async function buildDigests(dateISO: string): Promise<DoctorDigest[]> {
  const rows = await q<DigestRow>(
    `select d.id as doctor_id, d.name as doctor_name, d.email,
            a.patient_name, a.patient_phone, s.name as service_name, a.start_min, a.status
     from appointments a
     join doctors d on d.id = a.doctor_id
     join services s on s.id = a.service_id
     where a.appt_date = $1::date and a.status <> 'cancelled'
     order by d.id, a.start_min`,
    [dateISO],
  );

  const byDoctor = new Map<number, DoctorDigest>();
  for (const row of rows) {
    const id = Number(row.doctor_id);
    if (!byDoctor.has(id)) {
      byDoctor.set(id, {
        doctor_id: id,
        doctor_name: row.doctor_name,
        email: row.email ?? '',
        subject: `مواعيدك يوم ${formatDateLong(dateISO)}`,
        text: '',
        count: 0,
      });
    }
    byDoctor.get(id)!.count += 1;
  }

  for (const digest of byDoctor.values()) {
    const lines = rows
      .filter((row) => Number(row.doctor_id) === digest.doctor_id)
      .map(
        (row) =>
          `• ${formatTime(Number(row.start_min))} — ${row.patient_name} · ${row.patient_phone} · ${row.service_name}`,
      );
    digest.text = [
      `مرحبًا ${digest.doctor_name}،`,
      '',
      `مواعيدك يوم ${formatDateLong(dateISO)}: ${digest.count}`,
      '',
      ...lines,
      '',
      '— نظام مواعيد العيادة',
    ].join('\n');
  }

  return [...byDoctor.values()];
}

export async function sendDigest(dateISO: string): Promise<SendReport & { skippedNoEmail: number; telegramSent: number; telegramMessageId?: number; telegramError?: string }> {
  const digests = await buildDigests(dateISO);
  const items: SendReport['items'] = [];
  let skippedNoEmail = 0;
  let telegramSent = 0;
  let telegramMessageId: number | undefined;
  let telegramError: string | undefined;
  for (const digest of digests) {
    if (!digest.email) {
      skippedNoEmail += 1;
      continue;
    }
    const result = await sendMail({ to: digest.email, subject: digest.subject, text: digest.text });
    items.push({ id: digest.doctor_id, to: digest.email, ok: result.ok, error: result.error });
  }

  if (digests.length > 0) {
    const total = digests.reduce((sum, digest) => sum + digest.count, 0);
    const doctorNames = digests.map((digest) => `${digest.doctor_name} (${digest.count})`).join('، ');
    const text = [
      `📋 <b>مواعيد النهاردة — ${escapeHtml(formatDateLong(dateISO))}</b>`,
      `الإجمالي: <b>${total}</b> ميعاد · دكاترة عندهم مواعيد: ${escapeHtml(doctorNames)}`,
      '',
      ...digests.map((digest) => `<b>${escapeHtml(digest.doctor_name)}</b>\n${escapeHtml(digest.text)}`),
    ].join('\n');
    const pushed = await sendTelegram(text);
    if (pushed.ok && !pushed.skipped) telegramSent = digests.length;
    telegramMessageId = pushed.messageId;
    telegramError = pushed.error;
  }
  return {
    date: dateISO,
    total: digests.length,
    sent: items.filter((item) => item.ok).length,
    failed: items.filter((item) => !item.ok).length,
    skippedNoEmail,
    telegramSent,
    telegramMessageId,
    telegramError,
    items,
  };
}

export type NotifyAppointment = {
  patient_name: string;
  patient_phone: string;
  service_name: string;
  doctor_name: string;
  appt_date: string;
  start_min: number;
  token: string;
};

/** Telegram text for a brand new booking. */
export function newBookingMessage(appointment: NotifyAppointment): string {
  return [
    '🩺 <b>حجز جديد</b>',
    `المريض: ${escapeHtml(appointment.patient_name)}`,
    `الموبايل: ${escapeHtml(appointment.patient_phone)}`,
    `الخدمة: ${escapeHtml(appointment.service_name)}`,
    `الميعاد: ${escapeHtml(formatDateLong(appointment.appt_date))} — ${escapeHtml(formatTime(Number(appointment.start_min)))}`,
    `الدكتور: ${escapeHtml(appointment.doctor_name)}`,
    `رقم الحجز: ${escapeHtml(appointment.token.slice(0, 6).toUpperCase())}`,
  ].join('\n');
}

/** Pushes a new booking to Telegram. Never throws: a notification must not break a booking. */
export async function notifyNewBooking(token: string): Promise<TelegramResult> {
  try {
    const appointment = await getAppointmentByToken(token);
    if (!appointment) return { ok: false, error: 'appointment not found' };
    return await sendTelegram(newBookingMessage(appointment));
  } catch (error) {
    return { ok: false, error: (error as Error).message };
  }
}

export type DaySummary = {
  date: string;
  total: number;
  attended: number;
  noShow: number;
  cancelled: number;
  pending: number;
  perDoctor: { doctor: string; total: number; attended: number; noShow: number; cancelled: number }[];
};

/** Counts for one day, per doctor and for the clinic. */
export async function buildDaySummary(dateISO: string): Promise<DaySummary> {
  const rows = await q<{ doctor_name: string; status: string }>(
    `select d.name as doctor_name, a.status
     from appointments a
     join doctors d on d.id = a.doctor_id
     where a.appt_date = $1::date`,
    [dateISO],
  );

  const summary: DaySummary = {
    date: dateISO,
    total: rows.length,
    attended: 0,
    noShow: 0,
    cancelled: 0,
    pending: 0,
    perDoctor: [],
  };

  const byDoctor = new Map<string, DaySummary['perDoctor'][number]>();
  for (const row of rows) {
    if (!byDoctor.has(row.doctor_name)) {
      byDoctor.set(row.doctor_name, { doctor: row.doctor_name, total: 0, attended: 0, noShow: 0, cancelled: 0 });
    }
    const entry = byDoctor.get(row.doctor_name)!;
    entry.total += 1;

    if (row.status === 'completed') {
      summary.attended += 1;
      entry.attended += 1;
    } else if (row.status === 'no_show') {
      summary.noShow += 1;
      entry.noShow += 1;
    } else if (row.status === 'cancelled') {
      summary.cancelled += 1;
      entry.cancelled += 1;
    } else {
      summary.pending += 1;
    }
  }

  summary.perDoctor = [...byDoctor.values()].sort((a, b) => b.total - a.total);
  return summary;
}

export function daySummaryMessage(summary: DaySummary): string {
  const lines = [
    `🌙 <b>ملخص اليوم — ${escapeHtml(formatDateLong(summary.date))}</b>`,
    `إجمالي الحجوزات: <b>${summary.total}</b>`,
    `حضروا: <b>${summary.attended}</b> · مفيش حضور: <b>${summary.noShow}</b> · ملغية: <b>${summary.cancelled}</b> · لسه مفتوحة: <b>${summary.pending}</b>`,
  ];

  if (summary.perDoctor.length > 0) {
    lines.push('');
    lines.push('<b>بالدكتور</b>');
    for (const doctor of summary.perDoctor) {
      lines.push(
        `• ${escapeHtml(doctor.doctor)}: ${doctor.total} — حضر ${doctor.attended} · غياب ${doctor.noShow} · ملغي ${doctor.cancelled}`,
      );
    }
  } else {
    lines.push('');
    lines.push('مفيش حجوزات في اليوم ده.');
  }

  return lines.join('\n');
}

export async function sendDaySummary(dateISO: string) {
  const summary = await buildDaySummary(dateISO);
  const pushed = await sendTelegram(daySummaryMessage(summary));
  return { summary, telegram: pushed };
}
