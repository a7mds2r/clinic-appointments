import { hashPassword, verifyPassword } from '../../db/password.mjs';
import { q, q1 } from './db';
import { normalizePhone } from './phone';

export type Staff = {
  id: number;
  name: string;
  phone: string;
  role: 'staff' | 'doctor';
  doctor_id: number | null;
};

export { hashPassword, verifyPassword };

/** Finds an active staff member by phone and checks the password. */
export async function authenticate(rawPhone: string, password: string): Promise<Staff | null> {
  const phone = normalizePhone(rawPhone);
  if (!phone || !password) return null;
  const row = await q1<Staff & { password_hash: string }>(
    `select id, name, phone, role, doctor_id, password_hash
     from staff where phone = $1 and active`,
    [phone],
  );
  if (!row) return null;
  if (!verifyPassword(password, row.password_hash)) return null;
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
