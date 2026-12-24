import { NextResponse } from 'next/server';
import { SESSION_COOKIE, makeSession } from '@/lib/session';
import { authenticate } from '@/lib/staff';

export async function POST(request: Request) {
  const form = await request.formData();
  const phone = String(form.get('phone') ?? '');
  const password = String(form.get('password') ?? '');
  const next = String(form.get('next') ?? '/clinic');
  const safeNext = next.startsWith('/clinic') ? next : '/clinic';

  const staff = await authenticate(phone, password);
  if (!staff) {
    const back = new URL('/clinic/login', request.url);
    back.searchParams.set('error', '1');
    if (phone) back.searchParams.set('phone', phone);
    return NextResponse.redirect(back, 303);
  }

  const response = NextResponse.redirect(new URL(safeNext, request.url), 303);
  response.cookies.set(SESSION_COOKIE, makeSession(staff.id, 12), {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    secure: process.env.NODE_ENV === 'production',
    maxAge: 12 * 3600,
  });
  return response;
}
