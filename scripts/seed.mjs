#!/usr/bin/env node
/**
 * Loads clinic.config.json into the database.
 *   node scripts/seed.mjs           -> refresh clinic setup, keep bookings
 *   node scripts/seed.mjs --reset   -> wipe everything (bookings included) first
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { SCHEMA_SQL_FULL } from '../db/schema.mjs';
import { hashPassword } from '../db/password.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const configPath = process.env.CLINIC_CONFIG || path.join(root, 'clinic.config.json');
const reset = process.argv.includes('--reset');

const config = JSON.parse(fs.readFileSync(configPath, 'utf8'));

function toMinutes(value) {
  const [hours, minutes] = String(value).split(':').map(Number);
  return hours * 60 + minutes;
}

async function connect() {
  const url = process.env.DATABASE_URL;
  if (url) {
    const { Pool } = await import('pg');
    const pool = new Pool({
      connectionString: url,
      ssl: /localhost|127\.0\.0\.1/.test(url) ? undefined : { rejectUnauthorized: false },
    });
    return {
      query: async (sql, params = []) => (await pool.query(sql, params)).rows,
      exec: async (sql) => { await pool.query(sql); },
      close: async () => pool.end(),
    };
  }
  const { PGlite } = await import('@electric-sql/pglite');
  const dir = process.env.PGLITE_DIR || path.join(root, '.data', 'pgdata');
  fs.mkdirSync(dir, { recursive: true });
  const client = new PGlite(dir);
  await client.waitReady;
  return {
    query: async (sql, params = []) => (await client.query(sql, params)).rows,
    exec: async (sql) => { await client.exec(sql); },
    close: async () => client.close(),
  };
}

const db = await connect();
await db.exec(SCHEMA_SQL_FULL);

if (reset) {
  await db.exec(`truncate table appointments, doctor_services, doctor_schedule, doctors, services, clinic_settings restart identity cascade;`);
  console.log('• reset: all tables cleared');
} else {
  const [{ count }] = await db.query('select count(*)::int as count from appointments');
  if (count > 0) {
    console.log(`• keeping ${count} existing booking(s)`);
  }
}

const clinic = config.clinic ?? {};
await db.query(
  `insert into clinic_settings (id, name, phone, address, slot_minutes, booking_window_days, lead_minutes)
   values (1, $1, $2, $3, $4, $5, $6)
   on conflict (id) do update set
     name = excluded.name,
     phone = excluded.phone,
     address = excluded.address,
     slot_minutes = excluded.slot_minutes,
     booking_window_days = excluded.booking_window_days,
     lead_minutes = excluded.lead_minutes`,
  [
    clinic.name ?? 'العيادة',
    clinic.phone ?? null,
    clinic.address ?? null,
    clinic.slotMinutes ?? 20,
    clinic.bookingWindowDays ?? 14,
    clinic.leadMinutes ?? 60,
  ],
);
console.log(`• clinic: ${clinic.name ?? 'العيادة'} (slot ${clinic.slotMinutes ?? 20} min)`);

const serviceIds = new Map();
for (const [index, service] of (config.services ?? []).entries()) {
  const existing = await db.query('select id from services where name = $1', [service.name]);
  let id;
  if (existing.length) {
    id = existing[0].id;
    await db.query('update services set note = $2, active = true, sort_order = $3 where id = $1', [
      id, service.note ?? null, index,
    ]);
  } else {
    const inserted = await db.query(
      'insert into services (name, note, sort_order) values ($1, $2, $3) returning id',
      [service.name, service.note ?? null, index],
    );
    id = inserted[0].id;
  }
  serviceIds.set(service.name, id);
}
console.log(`• services: ${serviceIds.size}`);

for (const [index, doctor] of (config.doctors ?? []).entries()) {
  const existing = await db.query('select id from doctors where name = $1', [doctor.name]);
  let id;
  if (existing.length) {
    id = existing[0].id;
    await db.query('update doctors set specialty = $2, active = true, sort_order = $3, email = $4 where id = $1', [
      id, doctor.specialty ?? null, index, doctor.email ?? null,
    ]);
  } else {
    const inserted = await db.query(
      'insert into doctors (name, specialty, sort_order, email) values ($1, $2, $3, $4) returning id',
      [doctor.name, doctor.specialty ?? null, index, doctor.email ?? null],
    );
    id = inserted[0].id;
  }

  await db.query('delete from doctor_services where doctor_id = $1', [id]);
  for (const serviceName of doctor.services ?? []) {
    const serviceId = serviceIds.get(serviceName);
    if (!serviceId) {
      console.warn(`  ! ${doctor.name}: خدمة مش معروفة "${serviceName}" - اتخطت`);
      continue;
    }
    await db.query('insert into doctor_services (doctor_id, service_id) values ($1, $2)', [id, serviceId]);
  }

  await db.query('delete from doctor_schedule where doctor_id = $1', [id]);
  for (const [weekday, ranges] of Object.entries(doctor.schedule ?? {})) {
    for (const [start, end] of ranges) {
      await db.query(
        'insert into doctor_schedule (doctor_id, weekday, start_min, end_min) values ($1, $2, $3, $4)',
        [id, Number(weekday), toMinutes(start), toMinutes(end)],
      );
    }
  }
  console.log(`• doctor: ${doctor.name}`);
}

for (const member of config.staff ?? []) {
  const hash = hashPassword(member.password);
  const existing = await db.query('select id from staff where phone = $1', [member.phone]);
  if (existing.length) {
    await db.query('update staff set name = $2, password_hash = $3, active = true where phone = $1', [member.phone, member.name, hash]);
  } else {
    await db.query('insert into staff (name, phone, password_hash, role) values ($1, $2, $3, $4)', [
      member.name, member.phone, hash, member.role ?? 'staff',
    ]);
  }
  console.log(`• staff: ${member.name} (${member.phone})`);
}

const [{ total }] = await db.query('select count(*)::int as total from appointments');
console.log(`\nتم. الحجوزات الموجودة: ${total}`);
await db.close();
