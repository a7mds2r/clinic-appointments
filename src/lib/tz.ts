export const TZ = process.env.CLINIC_TZ || 'Africa/Cairo';

export const AR_WEEKDAYS = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
const AR_MONTHS = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
const WEEKDAY_KEYS: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };

const pad = (n: number) => String(n).padStart(2, '0');

export type LocalNow = { date: string; minutes: number; weekday: number };

/** Current wall-clock date and minutes-of-day in the clinic timezone. */
export function localNow(now: Date = new Date()): LocalNow {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: TZ,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
    weekday: 'short',
  }).formatToParts(now);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '';
  const y = Number(get('year'));
  const m = Number(get('month'));
  const d = Number(get('day'));
  const minutes = (Number(get('hour')) % 24) * 60 + Number(get('minute'));
  return { date: `${y}-${pad(m)}-${pad(d)}`, minutes, weekday: WEEKDAY_KEYS[get('weekday')] ?? 0 };
}

export function isISODate(value: unknown): value is string {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(`${value}T00:00:00Z`));
}

export function weekdayOfISO(dateISO: string): number {
  return new Date(`${dateISO}T00:00:00Z`).getUTCDay();
}

export function addDaysISO(dateISO: string, days: number): string {
  const d = new Date(`${dateISO}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export function diffDays(fromISO: string, toISO: string): number {
  return Math.round((Date.parse(`${toISO}T00:00:00Z`) - Date.parse(`${fromISO}T00:00:00Z`)) / 86400000);
}

export function formatTime(minutes: number): string {
  const h = Math.floor(minutes / 60) % 24;
  const m = minutes % 60;
  const suffix = h < 12 ? 'ص' : 'م';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${pad(m)} ${suffix}`;
}

export function formatDateLong(dateISO: string): string {
  const weekday = weekdayOfISO(dateISO);
  const [, month, day] = dateISO.split('-').map(Number);
  return `${AR_WEEKDAYS[weekday]} ${day} ${AR_MONTHS[month - 1]}`;
}

export function formatDateShort(dateISO: string): string {
  const [, month, day] = dateISO.split('-').map(Number);
  return `${day}/${month}`;
}

export function weekdayName(weekday: number): string {
  return AR_WEEKDAYS[weekday] ?? '';
}

/** A stored timestamp (ISO) as clinic wall-clock time, e.g. ١١:٢٠ م. */
export function formatClockISO(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: TZ,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date);
  const hour = Number(parts.find((p) => p.type === 'hour')?.value ?? '0');
  const minute = Number(parts.find((p) => p.type === 'minute')?.value ?? '0');
  return formatTime((hour % 24) * 60 + minute);
}
