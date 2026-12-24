export const SCHEMA_SQL = `
create table if not exists clinic_settings (
  id integer primary key default 1,
  name text not null default 'العيادة',
  phone text,
  address text,
  slot_minutes integer not null default 20,
  booking_window_days integer not null default 14,
  lead_minutes integer not null default 60,
  timezone text not null default 'Africa/Cairo',
  constraint clinic_settings_single check (id = 1)
);

create table if not exists doctors (
  id serial primary key,
  name text not null,
  specialty text,
  active boolean not null default true,
  sort_order integer not null default 0
);

create table if not exists services (
  id serial primary key,
  name text not null,
  note text,
  active boolean not null default true,
  sort_order integer not null default 0
);

create table if not exists doctor_services (
  doctor_id integer not null references doctors(id) on delete cascade,
  service_id integer not null references services(id) on delete cascade,
  primary key (doctor_id, service_id)
);

create table if not exists doctor_schedule (
  id serial primary key,
  doctor_id integer not null references doctors(id) on delete cascade,
  weekday integer not null check (weekday between 0 and 6),
  start_min integer not null check (start_min >= 0 and start_min < 1440),
  end_min integer not null check (end_min > start_min and end_min <= 1440)
);

create table if not exists appointments (
  id serial primary key,
  doctor_id integer not null references doctors(id),
  service_id integer not null references services(id),
  appt_date date not null,
  start_min integer not null,
  end_min integer not null,
  patient_name text not null,
  patient_phone text not null,
  notes text,
  status text not null default 'booked',
  cancel_reason text,
  token text not null unique,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint appointments_status_check
    check (status in ('booked', 'confirmed', 'cancelled', 'completed', 'no_show'))
);

create unique index if not exists appointments_slot_uidx
  on appointments (doctor_id, appt_date, start_min)
  where status <> 'cancelled';

create index if not exists appointments_date_idx on appointments (appt_date, doctor_id);
`;
