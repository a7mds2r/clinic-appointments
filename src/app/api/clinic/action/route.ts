import { NextResponse } from 'next/server';
import { currentStaff } from '@/lib/auth-server';
import { runStaffAction, type StaffAction } from '@/lib/booking';
import { isCrossSite } from '@/lib/http';

const ACTIONS: StaffAction[] = ['confirm', 'cancel', 'complete', 'no_show', 'reopen'];

export async function POST(request: Request) {
  if (isCrossSite(request)) return new Response('Forbidden', { status: 403 });

  // The cookie alone is not enough: the staff row has to still exist and be
  // active, so removing someone actually removes their access.
  const staff = await currentStaff();
  if (!staff) {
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
    const result = await runStaffAction(id, action, {
      reason,
      actor: { kind: 'site', name: staff.name },
    });
    // A change that did not happen must not look like one.
    if (!result.ok && result.error !== 'unchanged') back.searchParams.set('error', result.error);
  }
  return NextResponse.redirect(back, 303);
}
