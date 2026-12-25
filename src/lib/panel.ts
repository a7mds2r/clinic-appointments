import { escapeHtml, type InlineButton } from './telegram';
import { whatsappNumber } from './phone';
import { formatClockISO, formatDateLong, formatDateShort, formatTime } from './tz';
import type { Appointment, AppointmentStatus } from './data';

/** Everything the panel needs to draw one booking. */
export type PanelAppointment = Pick<
  Appointment,
  'id' | 'token' | 'patient_name' | 'patient_phone' | 'service_name' | 'doctor_name' | 'appt_date' | 'start_min'
> & {
  status?: AppointmentStatus;
  notes?: string | null;
  cancel_reason?: string | null;
  doctor_id?: number | null;
};

/**
 * The clinic's Telegram panel: one place that decides how a booking looks and
 * which buttons it carries. The site is the source of truth; this module only
 * renders what the database says.
 */

export type PanelEvent = 'new' | 'confirm' | 'cancel' | 'postpone' | 'sync';

export type Actor = {
  kind: 'owner' | 'doctor' | 'staff' | 'site' | 'system';
  chatId?: string | null;
  name?: string | null;
};

const STATUS_TAG: Record<AppointmentStatus, string> = {
  booked: '🟢 حجز جديد',
  confirmed: '✅ مؤكد',
  cancelled: '🔴 إلغاء موعد',
  completed: '✔️ خلص',
  no_show: '⚠️ مفيش حضور',
};

const EVENT_TAG: Record<PanelEvent, string> = {
  new: '🟢 حجز جديد',
  confirm: '✅ مؤكد',
  cancel: '🔴 إلغاء موعد',
  postpone: '🟡 تعديل موعد',
  sync: '🔄 تحديث',
};

const EVENT_WORD: Record<PanelEvent, string> = {
  new: 'حجز جديد',
  confirm: 'تأكيد',
  cancel: 'إلغاء',
  postpone: 'تأجيل',
  sync: 'تحديث',
};

export function statusTag(status: AppointmentStatus): string {
  return STATUS_TAG[status] ?? '🟢 حجز جديد';
}

/** The short reference the clinic quotes on the phone. */
export function bookingRef(token: string): string {
  return String(token ?? '').slice(0, 6).toUpperCase();
}

export type MessageOptions = {
  event?: PanelEvent;
  actor?: Actor | null;
  at?: string | null;
  clinicName?: string | null;
  previous?: { date: string; startMin: number } | null;
};

export function appointmentMessage(appointment: PanelAppointment, options: MessageOptions = {}): string {
  const event = options.event ?? 'new';
  const status = appointment.status ?? 'booked';
  const tag = event === 'sync' ? statusTag(status) : EVENT_TAG[event];
  const when = `${formatDateLong(appointment.appt_date)} · ${formatTime(Number(appointment.start_min))}`;
  const lines = [
    `${tag} — ${when}`,
    `${escapeHtml(appointment.patient_name)} · ${escapeHtml(appointment.service_name)}`,
    escapeHtml(appointment.doctor_name),
    `📱 <code>${escapeHtml(appointment.patient_phone)}</code> · رقم <code>${escapeHtml(bookingRef(appointment.token))}</code>`,
  ];

  const note = (appointment.notes ?? '').trim();
  if (note) lines.push(`<blockquote>📝 ${escapeHtml(note.slice(0, 200))}</blockquote>`);

  const reason = (appointment.cancel_reason ?? '').trim();
  if (reason && status === 'cancelled') {
    lines.push(`<blockquote>سبب الإلغاء: ${escapeHtml(reason.slice(0, 200))}</blockquote>`);
  }

  if (options.previous) {
    lines.push(
      `<i>كان: ${formatDateLong(options.previous.date)} · ${formatTime(Number(options.previous.startMin))}</i>`,
    );
  }

  if (options.actor && options.at) {
    const who = options.actor.name ? escapeHtml(options.actor.name) : 'فريق العيادة';
    lines.push(`<i>${EVENT_WORD[event]} بواسطة ${who} · ${formatClockISO(options.at)}</i>`);
  }

  return lines.join('\n');
}

/** A WhatsApp chat with the patient, the message already written for the clinic. */
export function patientWhatsappUrl(appointment: PanelAppointment, clinicName?: string | null): string {
  const clinic = (clinicName ?? '').trim() || 'العيادة';
  const when = `${formatDateLong(appointment.appt_date)} الساعة ${formatTime(Number(appointment.start_min))}`;
  const name = appointment.patient_name;
  const status = appointment.status ?? 'booked';
  let body: string;
  if (status === 'cancelled') {
    body = `أهلاً ${name}، موعدك في ${clinic} يوم ${when} اتلغى. تحب نحجزلك ميعاد تاني؟`;
  } else if (status === 'confirmed') {
    body = `أهلاً ${name}، موعدك في ${clinic} اتأكد: ${when}. لو محتاج تغيّره كلمنا.`;
  } else {
    body = `أهلاً ${name}، حجزك في ${clinic} يوم ${when}. لو محتاج تغيّره كلمنا.`;
  }
  return `https://wa.me/${whatsappNumber(appointment.patient_phone)}?text=${encodeURIComponent(body)}`;
}

export type SlotChoice = { date: string; startMin: number };

export function slotButtons(appointmentId: number, slots: SlotChoice[]): InlineButton[][] {
  const rows: InlineButton[][] = [];
  for (let index = 0; index < slots.length; index += 2) {
    rows.push(
      slots.slice(index, index + 2).map((slot) => ({
        text: `${formatDateShort(slot.date)} · ${formatTime(slot.startMin)}`,
        callback_data: `p:${appointmentId}:${slot.date}:${slot.startMin}`,
      })),
    );
  }
  rows.push([{ text: '↩️ رجوع', callback_data: `a:refresh:${appointmentId}` }]);
  return rows;
}

export type ButtonOptions = { clinicName?: string | null; slots?: SlotChoice[] };

/** Buttons follow the state: no confirm button on a booking that is already confirmed. */
export function panelButtons(appointment: PanelAppointment, options: ButtonOptions = {}): InlineButton[][] {
  const id = Number(appointment.id);
  if (options.slots && options.slots.length) return slotButtons(id, options.slots);

  const rows: InlineButton[][] = [];
  const status = appointment.status ?? 'booked';
  if (status === 'booked') {
    rows.push([
      { text: '✅ تأكيد', callback_data: `a:confirm:${id}` },
      { text: '⏭ تأجيل', callback_data: `a:postpone:${id}` },
      { text: '✖️ إلغاء', callback_data: `a:cancel:${id}` },
    ]);
  } else if (status === 'confirmed') {
    rows.push([
      { text: '⏭ تأجيل', callback_data: `a:postpone:${id}` },
      { text: '✖️ إلغاء', callback_data: `a:cancel:${id}` },
    ]);
  } else {
    rows.push([{ text: '🔄 تحديث الحالة', callback_data: `a:refresh:${id}` }]);
  }
  rows.push([{ text: '💬 واتساب للمريض', url: patientWhatsappUrl(appointment, options.clinicName) }]);
  return rows;
}

/** The postpone view: only slots the database actually has free. */
export function postponeView(appointment: PanelAppointment, slots: SlotChoice[], clinicName?: string | null): string {
  const lines = [
    appointmentMessage(appointment, { event: 'sync' }),
    '',
    '🟡 اختار الميعاد الجديد — دي المواعيد الفاضية فعلاً في الموقع:',
  ];
  for (const slot of slots) {
    lines.push(`• ${formatDateLong(slot.date)} · ${formatTime(slot.startMin)}`);
  }
  return lines.join('\n');
}

/** Rows of the morning digest: compact, first line carries the day. */
export function digestMessage(
  dateISO: string,
  doctors: { name: string; count: number }[],
  total: number,
): string {
  const names =
    doctors.length === 1
      ? escapeHtml(doctors[0].name)
      : doctors.map((doctor) => `${escapeHtml(doctor.name)} (${doctor.count})`).join('، ');
  return [
    `📋 ملخص جدول اليوم — ${formatDateLong(dateISO)} · ${total} حجز`,
    names || 'مفيش حجوزات',
  ].join('\n');
}
