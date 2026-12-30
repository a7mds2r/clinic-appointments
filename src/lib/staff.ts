import crypto from 'node:crypto';
import { hashPassword, verifyPassword } from '../../db/password.mjs';
import { q, q1 } from './db';
import { normalizePhone } from './phone';
import { clinicChatId, ownerChatId } from './telegram';

export { hashPassword, verifyPassword };

/** The clinic login (the website), unchanged. */
export type Staff = {
  id: number;
  name: string;
  phone: string;
  role: 'staff' | 'doctor';
  doctor_id: number | null;
};

/**
 * A hash of a value nobody knows, made once per process. A login for a phone
 * that is not in the table has to cost the same as a wrong password: without
 * this the no-row path skips scrypt and answers in about a millisecond, which
 * turns the login form into a way to find out which staff numbers exist.
 */
let dummyHash: string | null = null;
function unknownStaffHash(): string {
  if (!dummyHash) dummyHash = hashPassword(crypto.randomBytes(32).toString('hex'));
  return dummyHash;
}

/** Finds an active staff member by phone and checks the password. */
export async function authenticate(rawPhone: string, password: string): Promise<Staff | null> {
  const phone = normalizePhone(rawPhone);
  if (!phone || !password) return null;
  const row = await q1<Staff & { password_hash: string }>(
    `select id, name, phone, role, doctor_id, password_hash
     from staff where phone = $1 and active`,
    [phone],
  );
  // Verify before deciding, so a missing number and a wrong password take the
  // same time and answer the same way.
  const ok = verifyPassword(password, row?.password_hash ?? unknownStaffHash());
  if (!row || !ok) return null;
  return { id: Number(row.id), name: row.name, phone: row.phone, role: row.role, doctor_id: row.doctor_id };
}

export async function getStaffById(id: number): Promise<Staff | null> {
  const row = await q1<Staff>(
    `select id, name, phone, role, doctor_id from staff where id = $1 and active`,
    [id],
  );
  return row ? { ...row, id: Number(row.id) } : null;
}

export async function listStaff(): Promise<Staff[]> {
  return q<Staff>(`select id, name, phone, role, doctor_id from staff where active order by id`);
}

/* ------------------------------------------------------------------ the bot */

export type StaffRole = 'doctor' | 'staff';

export type StaffMember = {
  id: number;
  name: string;
  phone: string;
  role: StaffRole;
  doctor_id: number | null;
  active: boolean;
};

export type PanelActor =
  | { kind: 'owner'; name: string | null }
  | { kind: 'doctor'; staffId: number; doctorId: number | null; name: string }
  | { kind: 'secretary'; staffId: number; name: string };

/** The clinic is small on purpose: five people on the bot, no more. */
export const MAX_STAFF = 5;

/**
 * True only when the contact card Telegram delivered is the sender's own
 * account. Telegram lets a user share any card from their address book, not
 * only their own number, so a phone number on its own proves nothing: without
 * this check, knowing a staff member's number is enough to be linked as them.
 */
export function isOwnContact(
  contact: { user_id?: number | string } | undefined,
  fromId: number | string | undefined,
): boolean {
  if (!contact || fromId === undefined || contact.user_id === undefined) return false;
  return String(contact.user_id) === String(fromId);
}

export async function staffByPhone(phone: string): Promise<StaffMember | null> {
  const normalized = normalizePhone(phone);
  if (!normalized) return null;
  return q1<StaffMember>(
    `select id, name, phone, role, doctor_id, active
     from staff
     where phone = $1 and active = true`,
    [normalized],
  );
}

export async function staffByChat(chatId: string | number): Promise<StaffMember | null> {
  return q1<StaffMember>(
    `select s.id, s.name, s.phone, s.role, s.doctor_id, s.active
     from telegram_chats t
     join staff s on s.id = t.staff_id
     where t.chat_id = $1 and t.verified_at is not null and s.active = true`,
    [String(chatId)],
  );
}

export async function linkChat(chatId: string | number, staffId: number): Promise<void> {
  await q(
    `insert into telegram_chats (chat_id, staff_id, verified_at, pending_role)
     values ($1, $2, now(), null)
     on conflict (chat_id) do update
       set staff_id = $2, verified_at = now(), pending_role = null, last_seen_at = now()`,
    [String(chatId), staffId],
  );
  await q(`update staff set telegram_chat_id = $2 where id = $1`, [staffId, String(chatId)]);
}

export async function unlinkChat(chatId: string | number): Promise<void> {
  await q(
    `update telegram_chats set staff_id = null, verified_at = null, pending_role = null where chat_id = $1`,
    [String(chatId)],
  );
  await q(`update staff set telegram_chat_id = null where telegram_chat_id = $1`, [String(chatId)]);
}

export async function setPendingRole(chatId: string | number, role: StaffRole): Promise<void> {
  await q(
    `insert into telegram_chats (chat_id, pending_role) values ($1, $2)
     on conflict (chat_id) do update set pending_role = $2, last_seen_at = now()`,
    [String(chatId), role],
  );
}

export async function pendingRole(chatId: string | number): Promise<StaffRole | null> {
  const row = await q1<{ pending_role: string | null }>(
    `select pending_role from telegram_chats where chat_id = $1`,
    [String(chatId)],
  );
  return row?.pending_role === 'doctor' || row?.pending_role === 'staff' ? row.pending_role : null;
}

export async function panelActor(chatId: string | number): Promise<PanelActor | null> {
  const owner = ownerChatId();
  if (owner && String(chatId) === String(owner)) return { kind: 'owner', name: null };

  const member = await staffByChat(chatId);
  if (!member) return null;
  if (member.role === 'doctor') {
    return { kind: 'doctor', staffId: member.id, doctorId: member.doctor_id, name: member.name };
  }
  return { kind: 'secretary', staffId: member.id, name: member.name };
}

/** A doctor only touches his own patients; the owner and the secretary see the clinic. */
export function canActOn(actor: PanelActor, appointment: { doctor_id: number | string }): boolean {
  if (actor.kind === 'doctor') return Number(actor.doctorId) === Number(appointment.doctor_id);
  return true;
}

/** Clinic-wide notifications: the owner's chat plus every verified secretary. */
export async function clinicChats(): Promise<string[]> {
  const owner = await clinicChatId();
  const rows = await q<{ chat_id: string }>(
    `select t.chat_id
     from telegram_chats t
     join staff s on s.id = t.staff_id
     where t.verified_at is not null and s.active = true and s.role = 'staff'
     order by t.chat_id`,
  );
  const chats = [owner, ...rows.map((row) => String(row.chat_id))].filter(Boolean) as string[];
  return [...new Set(chats)];
}

/** The chat of the doctor a booking belongs to, when that doctor is on the bot. */
export async function doctorChat(doctorId: number | string | null): Promise<string | null> {
  if (doctorId === null || doctorId === undefined) return null;
  const row = await q1<{ chat_id: string }>(
    `select t.chat_id
     from telegram_chats t
     join staff s on s.id = t.staff_id
     where t.verified_at is not null and s.active = true and s.role = 'doctor' and s.doctor_id = $1
     order by t.verified_at desc
     limit 1`,
    [Number(doctorId)],
  );
  return row ? String(row.chat_id) : null;
}

/** Problems in the staff list of clinic.config.json, in plain language. */
export function validateStaffConfig(list: unknown): string[] {
  const problems: string[] = [];
  if (list === undefined) return problems;
  if (!Array.isArray(list)) return ['staff لازم تكون قائمة'];

  if (list.length > MAX_STAFF) {
    problems.push(`الحد الأقصى ${MAX_STAFF} أفراد، وعندك ${list.length} في القائمة`);
  }
  const phones = new Set<string>();
  for (const [index, raw] of list.entries()) {
    const member = raw as { name?: string; phone?: string; password?: string; role?: string };
    const label = member?.name || `#${index + 1}`;
    const phone = normalizePhone(member?.phone);
    if (!phone) problems.push(`${label}: رقم الموبايل مش مظبوط`);
    else if (phones.has(phone)) problems.push(`${label}: الرقم ${phone} مكرر`);
    else phones.add(phone);
    if (!member?.name) problems.push(`#${index + 1}: الاسم مطلوب`);
    if (!member?.password || String(member.password).length < 6) problems.push(`${label}: كلمة السر ٦ حروف على الأقل`);
    if (member?.role && !['doctor', 'staff'].includes(member.role)) {
      problems.push(`${label}: الدور لازم يكون doctor أو staff`);
    }
  }
  return problems;
}
