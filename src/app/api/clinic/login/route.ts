import { NextResponse } from 'next/server';
import { SESSION_COOKIE, makeSession } from '@/lib/session';
import { isCrossSite } from '@/lib/http';
import { authenticate } from '@/lib/staff';
import { clearLoginFailures, loginBlocked, recordLoginFailure } from '@/lib/login-guard';
import { normalizePhone } from '@/lib/phone';

export async function POST(request: Request) {
  if (isCrossSite(request)) return new Response('Forbidden', { status: 403 });

  const form = await request.formData();
  const phone = String(form.get('phone') ?? '');
  const password = String(form.get('password') ?? '');
  const next = String(form.get('next') ?? '/clinic');
  const safeNext = next.startsWith('/clinic') ? next : '/clinic';

  const ip = (request.headers.get('x-forwarded-for') ?? '').split(',')[0].trim() || 'unknown';
  const key = normalizePhone(phone) ?? phone.trim();
  if (key && (await loginBlocked(key, ip))) {
    const back = new URL('/clinic/login', request.url);
    back.searchParams.set('error', 'blocked');
    return NextResponse.redirect(back, 303);
  }

  const staff = await authenticate(phone, password);
  if (!staff) {
    if (key) await recordLoginFailure(key, ip);
    const back = new URL('/clinic/login', request.url);
    back.searchParams.set('error', '1');
    if (phone) back.searchParams.set('phone', phone);
    return NextResponse.redirect(back, 303);
  }
  await clearLoginFailures(key);

  const session = makeSession(staff.id, 12);
  if (!session) {
    // No SESSION_SECRET: signing a session would mean signing it with nothing.
    const back = new URL('/clinic/login', request.url);
    back.searchParams.set('error', 'unconfigured');
    return NextResponse.redirect(back, 303);
  }

  const response = NextResponse.redirect(new URL(safeNext, request.url), 303);
  response.cookies.set(SESSION_COOKIE, session, {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    secure: process.env.NODE_ENV === 'production',
    maxAge: 12 * 3600,
  });
  return response;
}
