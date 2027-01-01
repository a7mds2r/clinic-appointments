// Every table this file creates gets row level security right after it, and there are
// no policies, which is default deny for any role that is not the owner: the app
// connects as the owning role, which bypasses RLS, so nothing changes for it. Neon,
// the production database, does not serve the public schema over a REST API the way a
// hosted PostgREST does, so this is defence in depth: if a second role or a public data
// API is ever pointed at this database, it still reads and writes nothing.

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

alter table clinic_settings enable row level security;

create table if not exists doctors (
  id serial primary key,
  name text not null,
  specialty text,
  active boolean not null default true,
  sort_order integer not null default 0
);

alter table doctors enable row level security;

create table if not exists services (
  id serial primary key,
  name text not null,
  note text,
  active boolean not null default true,
  sort_order integer not null default 0
);

alter table services enable row level security;

create table if not exists doctor_services (
  doctor_id integer not null references doctors(id) on delete cascade,
  service_id integer not null references services(id) on delete cascade,
  primary key (doctor_id, service_id)
);

alter table doctor_services enable row level security;

create table if not exists doctor_schedule (
  id serial primary key,
  doctor_id integer not null references doctors(id) on delete cascade,
  weekday integer not null check (weekday between 0 and 6),
  start_min integer not null check (start_min >= 0 and start_min < 1440),
  end_min integer not null check (end_min > start_min and end_min <= 1440)
);

alter table doctor_schedule enable row level security;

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

alter table appointments enable row level security;

create unique index if not exists appointments_slot_uidx
  on appointments (doctor_id, appt_date, start_min)
  where status <> 'cancelled';

create index if not exists appointments_date_idx on appointments (appt_date, doctor_id);
`;

export const SCHEMA_SQL_FULL = SCHEMA_SQL + `
create table if not exists staff (
  id serial primary key,
  name text not null,
  phone text not null unique,
  password_hash text not null,
  role text not null default 'staff',
  doctor_id integer references doctors(id) on delete set null,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  constraint staff_role_check check (role in ('staff', 'doctor'))
);

alter table staff enable row level security;

alter table doctors add column if not exists email text;
alter table appointments add column if not exists patient_email text;
alter table appointments add column if not exists reminder_sent_at timestamptz;
alter table appointments add column if not exists confirmation_sent_at timestamptz;

create table if not exists booking_attempts (
  id serial primary key,
  ip text,
  phone text,
  created_at timestamptz not null default now()
);

alter table booking_attempts enable row level security;

create table if not exists telegram_chats (
  chat_id text primary key,
  name text,
  created_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now()
);

alter table telegram_chats enable row level security;
`;

export const PANEL_SQL = `
create table if not exists login_attempts (
  id serial primary key,
  phone text,
  ip text,
  created_at timestamptz not null default now()
);

alter table login_attempts enable row level security;

create index if not exists login_attempts_created_idx on login_attempts (created_at);

create table if not exists appointment_events (
  id serial primary key,
  appointment_id integer not null,
  booking_ref text,
  action text not null,
  from_status text,
  to_status text,
  from_date date,
  from_start integer,
  to_date date,
  to_start integer,
  reason text,
  actor_kind text not null default 'system',
  actor_chat_id text,
  actor_name text,
  created_at timestamptz not null default now()
);

alter table appointment_events enable row level security;

create index if not exists appointment_events_appt_idx
  on appointment_events (appointment_id, created_at desc);
`;


export const STAFF_SQL = `
alter table telegram_chats add column if not exists staff_id integer;
alter table telegram_chats add column if not exists role text;
alter table telegram_chats add column if not exists verified_at timestamptz;
alter table telegram_chats add column if not exists pending_role text;
alter table staff add column if not exists telegram_chat_id text;

create index if not exists staff_phone_idx on staff (phone);
`;

export const SCHEMA_SQL_PANEL = SCHEMA_SQL_FULL + PANEL_SQL + STAFF_SQL;
