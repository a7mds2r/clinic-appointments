import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { SESSION_COOKIE, readSession } from './session';
import { getStaffById, type Staff } from './staff';

export async function currentStaff(): Promise<Staff | null> {
  const store = await cookies();
  const staffId = readSession(store.get(SESSION_COOKIE)?.value);
  if (!staffId) return null;
  return getStaffById(staffId);
}

export async function requireStaff(nextPath = '/clinic'): Promise<Staff> {
  const staff = await currentStaff();
  if (!staff) redirect(`/clinic/login?next=${encodeURIComponent(nextPath)}`);
  return staff;
}
