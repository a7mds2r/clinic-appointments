import { getAppointmentByToken, getSettings } from '@/lib/data';
import { localNow } from '@/lib/tz';

function stamp(dateISO: string, minutes: number): string {
  const [y, m, d] = dateISO.split('-');
  const hh = String(Math.floor(minutes / 60)).padStart(2, '0');
  const mm = String(minutes % 60).padStart(2, '0');
  return `${y}${m}${d}T${hh}${mm}00`;
}

export async function GET(request: Request) {
  const token = new URL(request.url).searchParams.get('token') ?? '';
  const [appointment, settings] = await Promise.all([getAppointmentByToken(token), getSettings()]);
  if (!appointment) return new Response('Not found', { status: 404 });

  const now = localNow();
  const nowStamp = `${now.date.replace(/-/g, '')}T${String(Math.floor(now.minutes / 60)).padStart(2, '0')}${String(now.minutes % 60).padStart(2, '0')}00Z`;
  const summary = `ميعاد في ${settings.name} - ${appointment.service_name}`;
  const description = `${appointment.doctor_name} - رقم الحجز ${appointment.token.slice(0, 6).toUpperCase()}`;

  const ics = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//clinic-appointments//AR//',
    'CALSCALE:GREGORIAN',
    'BEGIN:VEVENT',
    `UID:${appointment.token}@clinic-appointments`,
    `DTSTAMP:${nowStamp}`,
    `DTSTART;TZID=Africa/Cairo:${stamp(appointment.appt_date, appointment.start_min)}`,
    `DTEND;TZID=Africa/Cairo:${stamp(appointment.appt_date, appointment.end_min)}`,
    `SUMMARY:${summary}`,
    `DESCRIPTION:${description}`,
    settings.address ? `LOCATION:${settings.address}` : '',
    'END:VEVENT',
    'END:VCALENDAR',
  ].filter(Boolean).join('\r\n');

  return new Response(ics, {
    headers: {
      'content-type': 'text/calendar; charset=utf-8',
      'content-disposition': `attachment; filename="appointment-${appointment.token.slice(0, 6)}.ics"`,
    },
  });
}
