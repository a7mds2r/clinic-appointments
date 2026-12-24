import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { SESSION_COOKIE, isValidSession } from './session';

export async function isStaff(): Promise<boolean> {
  const store = await cookies();
  return isValidSession(store.get(SESSION_COOKIE)?.value);
}

export async function requireStaff(nextPath = '/clinic'): Promise<void> {
  if (!(await isStaff())) {
    redirect(`/clinic/login?next=${encodeURIComponent(nextPath)}`);
  }
}
