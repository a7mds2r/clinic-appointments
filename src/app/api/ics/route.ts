import { getAppointmentByToken, getSettings } from '@/lib/data';
import { bookingRef } from '@/lib/ref';

/** Local wall clock in the clinic zone, as an iCalendar local date-time. */
function stamp(dateISO: string, minutes: number): string {
  const [y, m, d] = dateISO.split('-');
  const hh = String(Math.floor(minutes / 60)).padStart(2, '0');
  const mm = String(minutes % 60).padStart(2, '0');
  return `${y}${m}${d}T${hh}${mm}00`;
}

/** RFC 5545 text escaping: backslash, semicolon, comma and newlines. */
function escapeText(value: string): string {
  return String(value)
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r?\n/g, '\\n');
}

/**
 * RFC 5545 folds a content line at 75 octets. Arabic is two bytes per letter,
 * so a plain line goes past that limit and strict clients refuse the file.
 */
function fold(line: string): string {
  const encoder = new TextEncoder();
  const out: string[] = [];
  let current = '';
  let bytes = 0;
  for (const char of line) {
    const size = encoder.encode(char).length;
    if (bytes + size > 73) {
      out.push(current);
      current = ' ';
      bytes = 1;
    }
    current += char;
    bytes += size;
  }
  out.push(current);
  return out.join('\r\n');
}

export async function GET(request: Request) {
  const token = new URL(request.url).searchParams.get('token') ?? '';
  const [appointment, settings] = await Promise.all([getAppointmentByToken(token), getSettings()]);
  if (!appointment) return new Response('Not found', { status: 404 });

  // DTSTAMP is UTC by definition: no local wall clock, no made-up Z.
  const nowStamp = `${new Date().toISOString().replace(/[-:]/g, '').split('.')[0]}Z`;
  const summary = `ميعاد في ${settings.name} - ${appointment.service_name}`;
  const description = `${appointment.doctor_name} - رقم الحجز ${bookingRef(appointment.token)}`;

  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//clinic-appointments//AR//',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'X-WR-TIMEZONE:Africa/Cairo',
    'BEGIN:VEVENT',
    `UID:${appointment.token}@clinic-appointments`,
    `DTSTAMP:${nowStamp}`,
    `DTSTART;TZID=Africa/Cairo:${stamp(appointment.appt_date, appointment.start_min)}`,
    `DTEND;TZID=Africa/Cairo:${stamp(appointment.appt_date, appointment.end_min)}`,
    `SUMMARY:${escapeText(summary)}`,
    `DESCRIPTION:${escapeText(description)}`,
    settings.address ? `LOCATION:${escapeText(settings.address)}` : '',
    'STATUS:CONFIRMED',
    'END:VEVENT',
    'END:VCALENDAR',
  ].filter(Boolean);

  const ics = lines.map(fold).join('\r\n');

  return new Response(ics, {
    headers: {
      'content-type': 'text/calendar; charset=utf-8',
      'content-disposition': `attachment; filename="appointment-${bookingRef(appointment.token)}.ics"`,
    },
  });
}
