import { q, q1 } from './db';
import type { Range } from './slots';
import { addDaysISO, diffDays, isISODate, localNow, weekdayOfISO } from './tz';

export type Settings = {
  name: string;
  phone: string | null;
  address: string | null;
  slot_minutes: number;
  booking_window_days: number;
  lead_minutes: number;
};

export type Service = { id: number; name: string; note: string | null };
export type Doctor = { id: number; name: string; specialty: string | null };

export type AppointmentStatus = 'booked' | 'confirmed' | 'cancelled' | 'completed' | 'no_show';

export type Appointment = {
  id: number;
  token: string;
  appt_date: string;
  start_min: number;
  end_min: number;
  status: AppointmentStatus;
  patient_name: string;
  patient_phone: string;
  patient_email: string | null;
  notes: string | null;
  cancel_reason: string | null;
  doctor_id: number;
  doctor_name: string;
  doctor_specialty: string | null;
  service_id: number;
  service_name: string;
  created_at: string;
};

export const STATUS_LABEL: Record<AppointmentStatus, string> = {
  booked: 'محجوز',
  confirmed: 'مؤكد',
  cancelled: 'ملغي',
  completed: 'خلص',
  no_show: 'مفيش حضور',
};

const DEFAULT_SETTINGS: Settings = {
  name: 'العيادة',
  phone: null,
  address: null,
  slot_minutes: 20,
  booking_window_days: 14,
  lead_minutes: 60,
};

export async function getSettings(): Promise<Settings> {
  const row = await q1<Settings>(
    `select name, phone, address, slot_minutes, booking_window_days, lead_minutes
     from clinic_settings where id = 1`,
  );
  return row ?? DEFAULT_SETTINGS;
}

export async function getServices(): Promise<Service[]> {
  return q<Service>(
    `select id, name, note from services where active order by sort_order, id`,
  );
}

/** The services a single doctor actually offers (solo clinics only show those). */
export async function getServicesForDoctor(doctorId: number): Promise<Service[]> {
  return q<Service>(
    `select s.id, s.name, s.note
     from services s
     join doctor_services ds on ds.service_id = s.id
     where s.active and ds.doctor_id = $1
     order by s.sort_order, s.id`,
    [doctorId],
  );
}

export async function getService(id: number): Promise<Service | null> {
  return q1<Service>(`select id, name, note from services where id = $1 and active`, [id]);
}

export async function getDoctors(serviceId?: number): Promise<Doctor[]> {
  if (serviceId) {
    return q<Doctor>(
      `select d.id, d.name, d.specialty
       from doctors d
       join doctor_services ds on ds.doctor_id = d.id
       where d.active and ds.service_id = $1
       order by d.sort_order, d.id`,
      [serviceId],
    );
  }
  return q<Doctor>(`select id, name, specialty from doctors where active order by sort_order, id`);
}

/** One doctor or several: the interface adapts, the data model does not change. */
export type ClinicShape = { solo: boolean; doctor: Doctor | null; doctors: Doctor[] };

export async function getClinicShape(): Promise<ClinicShape> {
  const doctors = await getDoctors();
  return { solo: doctors.length === 1, doctor: doctors[0] ?? null, doctors };
}

export async function getDoctor(id: number): Promise<Doctor | null> {
  return q1<Doctor>(`select id, name, specialty from doctors where id = $1 and active`, [id]);
}

export async function doctorOffersService(doctorId: number, serviceId: number): Promise<boolean> {
  const row = await q1(
    `select 1 as ok from doctor_services where doctor_id = $1 and service_id = $2`,
    [doctorId, serviceId],
  );
  return !!row;
}

export async function getRanges(doctorId: number, weekday: number): Promise<Range[]> {
  return q<Range>(
    `select start_min, end_min from doctor_schedule
     where doctor_id = $1 and weekday = $2 order by start_min`,
    [doctorId, weekday],
  );
}

export async function getTakenStarts(doctorId: number, dateISO: string): Promise<number[]> {
  const rows = await q<{ start_min: number }>(
    `select start_min from appointments
     where doctor_id = $1 and appt_date = $2::date and status <> 'cancelled'`,
    [doctorId, dateISO],
  );
  return rows.map((r) => Number(r.start_min));
}

/** Smallest start minute a patient may still book today. */
export function minStartFor(dateISO: string, leadMinutes: number, now = localNow()): number {
  if (dateISO !== now.date) return 0;
  return now.minutes + leadMinutes;
}

export async function getDayAppointments(dateISO: string): Promise<Appointment[]> {
  return q<Appointment>(
    `select a.id, a.token, a.appt_date::text as appt_date, a.start_min, a.end_min, a.status,
            a.patient_name, a.patient_phone, a.patient_email, a.notes, a.cancel_reason,
            a.doctor_id, d.name as doctor_name, d.specialty as doctor_specialty,
            a.service_id, s.name as service_name, a.created_at::text as created_at
     from appointments a
     join doctors d on d.id = a.doctor_id
     join services s on s.id = a.service_id
     where a.appt_date = $1::date
     order by a.start_min, a.doctor_id`,
    [dateISO],
  );
}

export async function getAppointmentByToken(token: string): Promise<Appointment | null> {
  return q1<Appointment>(
    `select a.id, a.token, a.appt_date::text as appt_date, a.start_min, a.end_min, a.status,
            a.patient_name, a.patient_phone, a.patient_email, a.notes, a.cancel_reason,
            a.doctor_id, d.name as doctor_name, d.specialty as doctor_specialty,
            a.service_id, s.name as service_name, a.created_at::text as created_at
     from appointments a
     join doctors d on d.id = a.doctor_id
     join services s on s.id = a.service_id
     where a.token = $1`,
    [token],
  );
}

export async function getAppointmentById(id: number): Promise<Appointment | null> {
  return q1<Appointment>(
    `select a.id, a.token, a.appt_date::text as appt_date, a.start_min, a.end_min, a.status,
            a.patient_name, a.patient_phone, a.patient_email, a.notes, a.cancel_reason,
            a.doctor_id, d.name as doctor_name, d.specialty as doctor_specialty,
            a.service_id, s.name as service_name, a.created_at::text as created_at
     from appointments a
     join doctors d on d.id = a.doctor_id
     join services s on s.id = a.service_id
     where a.id = $1`,
    [id],
  );
}

export type DayStats = { total: number; active: number; confirmed: number; cancelled: number; done: number };

export async function getDayStats(dateISO: string): Promise<DayStats> {
  const row = await q1<{ total: string; active: string; confirmed: string; cancelled: string; done: string }>(
    `select count(*)::text as total,
            count(*) filter (where status = 'booked')::text as active,
            count(*) filter (where status = 'confirmed')::text as confirmed,
            count(*) filter (where status = 'cancelled')::text as cancelled,
            count(*) filter (where status in ('completed', 'no_show'))::text as done
     from appointments where appt_date = $1::date`,
    [dateISO],
  );
  return {
    total: Number(row?.total ?? 0),
    active: Number(row?.active ?? 0),
    confirmed: Number(row?.confirmed ?? 0),
    cancelled: Number(row?.cancelled ?? 0),
    done: Number(row?.done ?? 0),
  };
}

/** First day inside the booking window that still has a free slot. */
export async function firstAvailableDate(doctorId: number, fromISO?: string): Promise<string | null> {
  const settings = await getSettings();
  const today = fromISO ?? localNow().date;
  const { slotsForDay } = await import('./slots');
  for (let i = 0; i < settings.booking_window_days; i += 1) {
    const date = addDaysISO(today, i);
    if (!isISODate(date)) continue;
    const ranges = await getRanges(doctorId, weekdayOfISO(date));
    if (!ranges.length) continue;
    const taken = await getTakenStarts(doctorId, date);
    const free = slotsForDay(ranges, settings.slot_minutes, taken, minStartFor(date, settings.lead_minutes));
    if (free.length) return date;
  }
  return null;
}

export { addDaysISO, diffDays, weekdayOfISO, isISODate, localNow };

export type WeekHours = { weekday: number; start_min: number; end_min: number };

/** Opening hours per weekday across all active doctors. */
export async function getWeekHours(): Promise<WeekHours[]> {
  return q<WeekHours>(
    `select s.weekday, min(s.start_min) as start_min, max(s.end_min) as end_min
     from doctor_schedule s
     join doctors d on d.id = s.doctor_id and d.active
     group by s.weekday
     order by s.weekday`,
  );
}

/** Every working range for a doctor, keyed by weekday (0 = Sunday). */
export async function getWeekRanges(doctorId: number): Promise<Record<number, Range[]>> {
  const rows = await q<{ weekday: number; start_min: number; end_min: number }>(
    `select weekday, start_min, end_min from doctor_schedule
     where doctor_id = $1 order by weekday, start_min`,
    [doctorId],
  );
  const out: Record<number, Range[]> = {};
  for (const row of rows) {
    const weekday = Number(row.weekday);
    if (!out[weekday]) out[weekday] = [];
    out[weekday].push({ start_min: Number(row.start_min), end_min: Number(row.end_min) });
  }
  return out;
}

/** Every booked start minute for a doctor between two dates, keyed by date. */
export async function getTakenInRange(
  doctorId: number,
  fromISO: string,
  toISO: string,
): Promise<Record<string, number[]>> {
  const rows = await q<{ appt_date: string; start_min: number }>(
    `select appt_date::text as appt_date, start_min from appointments
     where doctor_id = $1 and appt_date between $2::date and $3::date and status <> 'cancelled'`,
    [doctorId, fromISO, toISO],
  );
  const out: Record<string, number[]> = {};
  for (const row of rows) {
    const key = String(row.appt_date);
    if (!out[key]) out[key] = [];
    out[key].push(Number(row.start_min));
  }
  return out;
}
