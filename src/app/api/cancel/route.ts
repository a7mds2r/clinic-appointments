import { NextResponse } from 'next/server';
import { cancelAppointment } from '@/lib/booking';
import { isCrossSite } from '@/lib/http';

export async function POST(request: Request) {
  if (isCrossSite(request)) return new Response('Forbidden', { status: 403 });

  const form = await request.formData();
  const token = String(form.get('token') ?? '');
  const reason = String(form.get('reason') ?? '');

  const result = await cancelAppointment(token, reason);
  const target = new URL(`/a/${encodeURIComponent(token)}`, request.url);
  if (!result.ok) {
    target.searchParams.set('error', result.error);
  } else {
    target.searchParams.set('cancelled', '1');
  }
  return NextResponse.redirect(target, 303);
}
