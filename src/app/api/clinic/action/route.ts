import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { SESSION_COOKIE, isValidSession } from '@/lib/session';
import { applyStaffAction, type StaffAction } from '@/lib/booking';

const ACTIONS: StaffAction[] = ['confirm', 'cancel', 'complete', 'no_show', 'reopen'];

export async function POST(request: Request) {
  const store = await cookies();
  if (!isValidSession(store.get(SESSION_COOKIE)?.value)) {
    return NextResponse.redirect(new URL('/clinic/login', request.url), 303);
  }

  const form = await request.formData();
  const id = Number(form.get('id'));
  const action = String(form.get('action')) as StaffAction;
  const reason = String(form.get('reason') ?? '');
  const date = String(form.get('date') ?? '');
  const back = new URL('/clinic', request.url);
  if (date) back.searchParams.set('date', date);

  if (Number.isFinite(id) && ACTIONS.includes(action)) {
    await applyStaffAction(id, action, reason);
  }
  return NextResponse.redirect(back, 303);
}
