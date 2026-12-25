import { q } from './db';
import { sendMail, type MailResult } from './mail';
import { escapeHtml, sendTelegram, type InlineButton, type TelegramResult } from './telegram';
import {
  appointmentMessage,
  digestMessage,
  panelButtons,
  type PanelAppointment,
} from './panel';
import { getAppointmentByToken, getSettings } from './data';
import { clinicChats, doctorChat } from './staff';
import { whatsappNumber } from './phone';
import { formatDateLong, formatTime } from './tz';

export function baseUrl(): string {
  return (process.env.PUBLIC_BASE_URL || 'http://localhost:3000').replace(/\/$/, '');
}

const ref = (token: string) => token.slice(0, 6).toUpperCase();

/* ---------------------------------------------------------------- reminders */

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

/* -------------------------------------------------------------- new booking */

export type NotifyAppointment = PanelAppointment;

/** One line with the two facts that matter, then the details. */
export function newBookingMessage(appointment: NotifyAppointment): string {
  return appointmentMessage(appointment, { event: 'new' });
}

/** Buttons carry only the numeric id: nothing a stranger could read. */
export function bookingButtons(appointment: NotifyAppointment, clinicName?: string | null): InlineButton[][] {
  return panelButtons(appointment, { clinicName });
}

export async function notifyNewBooking(token: string): Promise<TelegramResult> {
  try {
    const appointment = await getAppointmentByToken(token);
    if (!appointment) return { ok: false, error: 'appointment not found' };
    const payload: NotifyAppointment = {
      ...appointment,
      id: Number(appointment.id),
      start_min: Number(appointment.start_min),
    };
    const settings = await getSettings();
    const text = newBookingMessage(payload);
    const buttons = bookingButtons(payload, settings.name);

    // The clinic sees every booking; the doctor also gets his own, in his own chat.
    const targets = await clinicChats();
    const own = await doctorChat(payload.doctor_id ?? appointment.doctor_id);
    if (own && !targets.includes(own)) targets.push(own);
    if (!targets.length) return await sendTelegram(text, undefined, buttons);

    let first: TelegramResult = { ok: false, error: 'no recipients' };
    for (const chat of targets) {
      const result = await sendTelegram(text, chat, buttons);
      if (!first.ok && !first.skipped) first = result;
    }
    return first;
  } catch (error) {
    return { ok: false, error: (error as Error).message };
  }
}

/* -------------------------------------------------------------------- digest */

type DigestRow = {
  id: number;
  doctor_id: number;
  doctor_name: string;
  email: string | null;
  patient_name: string;
  patient_phone: string;
  service_name: string;
  start_min: number;
  status: string;
};

export type DoctorDigest = {
  doctor_id: number;
  doctor_name: string;
  email: string;
  subject: string;
  text: string;
  count: number;
  rows: DigestRow[];
};

export async function buildDigests(dateISO: string): Promise<DoctorDigest[]> {
  const rows = await q<DigestRow>(
    `select a.id, d.id as doctor_id, d.name as doctor_name, d.email,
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
        rows: [],
      });
    }
    const digest = byDoctor.get(id)!;
    digest.count += 1;
    digest.rows.push({ ...row, id: Number(row.id), start_min: Number(row.start_min) });
  }

  for (const digest of byDoctor.values()) {
    const lines = digest.rows.map(
      (row) => `• ${formatTime(row.start_min)} — ${row.patient_name} · ${row.patient_phone} · ${row.service_name}`,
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

export async function sendDigest(
  dateISO: string,
): Promise<SendReport & { skippedNoEmail: number; telegramSent: number; telegramMessageId?: number; telegramError?: string }> {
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
    const lines = [
      digestMessage(
        dateISO,
        digests.map((digest) => ({ name: digest.doctor_name, count: digest.count })),
        total,
      ),
    ];
    for (const digest of digests) {
      lines.push('');
      lines.push(`<b>${escapeHtml(digest.doctor_name)}</b>`);
      for (const row of digest.rows) {
        lines.push(
          `• ${escapeHtml(formatTime(Number(row.start_min)))} — ${escapeHtml(row.patient_name)} · <code>${escapeHtml(row.patient_phone)}</code> · ${escapeHtml(row.service_name)}`,
        );
      }
    }

    const buttons: InlineButton[][] = [];
    for (const digest of digests) {
      for (const row of digest.rows) {
        if (row.status !== 'booked' || buttons.length >= 8) continue;
        buttons.push([
          { text: `✅ ${row.patient_name} ${formatTime(row.start_min)}`, callback_data: `a:confirm:${row.id}` },
          { text: '⏭', callback_data: `a:postpone:${row.id}` },
          { text: '✖️', callback_data: `a:cancel:${row.id}` },
        ]);
      }
    }

    const clinicText = lines.join('\n');
    const clinicTargets = await clinicChats();
    for (const chat of clinicTargets.length ? clinicTargets : [null]) {
      const pushed = await sendTelegram(clinicText, chat ?? undefined, buttons);
      if (pushed.ok && !pushed.skipped) telegramSent += 1;
      if (telegramMessageId === undefined && pushed.messageId) telegramMessageId = pushed.messageId;
      if (!pushed.ok) telegramError = pushed.error;
    }

    // Each doctor gets his own day in his own chat, never the whole clinic's.
    for (const digest of digests) {
      const chat = await doctorChat(digest.doctor_id);
      if (!chat) continue;
      const own = [
        digestMessage(dateISO, [{ name: digest.doctor_name, count: digest.count }], digest.count),
        ...digest.rows.map(
          (row) =>
            `• ${escapeHtml(formatTime(Number(row.start_min)))} — ${escapeHtml(row.patient_name)} · <code>${escapeHtml(row.patient_phone)}</code> · ${escapeHtml(row.service_name)}`,
        ),
      ].join('\n');
      const ownButtons: InlineButton[][] = digest.rows
        .filter((row) => row.status === 'booked')
        .slice(0, 8)
        .map((row) => [
          { text: `✅ ${row.patient_name} ${formatTime(Number(row.start_min))}`, callback_data: `a:confirm:${row.id}` },
          { text: '⏭', callback_data: `a:postpone:${row.id}` },
          { text: '✖️', callback_data: `a:cancel:${row.id}` },
        ]);
      await sendTelegram(own, chat, ownButtons);
    }
  }

  return {
    date: dateISO,
    total: digests.reduce((sum, digest) => sum + digest.count, 0),
    sent: items.filter((item) => item.ok).length,
    failed: items.filter((item) => !item.ok).length,
    skippedNoEmail,
    telegramSent,
    telegramMessageId,
    telegramError,
    items,
  };
}

/* --------------------------------------------------------------- day summary */

export type DaySummary = {
  date: string;
  total: number;
  attended: number;
  noShow: number;
  cancelled: number;
  pending: number;
  perDoctor: { doctor: string; total: number; attended: number; noShow: number; cancelled: number }[];
};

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
    `📋 <b>ملخص اليوم — ${summary.total} حجز، ${summary.attended} حضروا، ${summary.cancelled} ملغي</b>`,
    `مفيش حضور: ${summary.noShow} · لسه مفتوحة: ${summary.pending} · ${escapeHtml(formatDateLong(summary.date))}`,
  ];
  for (const doctor of summary.perDoctor) {
    lines.push(
      `• ${escapeHtml(doctor.doctor)}: ${doctor.total} — حضر ${doctor.attended} · غياب ${doctor.noShow} · ملغي ${doctor.cancelled}`,
    );
  }
  if (summary.perDoctor.length === 0) lines.push('مفيش حجوزات في اليوم ده.');
  return lines.join('\n');
}

export async function sendDaySummary(dateISO: string) {
  const summary = await buildDaySummary(dateISO);
  const pushed = await sendTelegram(daySummaryMessage(summary));
  return { summary, telegram: pushed };
}
