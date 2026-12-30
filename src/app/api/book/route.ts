import { NextResponse } from 'next/server';
import { createAppointment } from '@/lib/booking';
import { isCrossSite } from '@/lib/http';
import { notifyNewBooking } from '@/lib/notify';
import { checkBookingLimits, recordBookingAttempt } from '@/lib/limits';
import { normalizePhone } from '@/lib/phone';
import { bookingRef } from '@/lib/ref';

export async function POST(request: Request) {
  // A booking is a state change: another site must not post one in a visitor's name.
  if (isCrossSite(request)) return new Response('Forbidden', { status: 403 });

  const form = await request.formData();
  const read = (key: string) => String(form.get(key) ?? '');

  const service = read('service');
  const doctor = read('doctor');
  const date = read('date');
  const start = read('start');
  const name = read('name');
  const phone = read('phone');
  const email = read('email');
  const notes = read('notes');

  const ip = (request.headers.get('x-forwarded-for') ?? '').split(',')[0].trim() || 'unknown';
  const normalized = normalizePhone(phone);

  if (normalized) {
    const verdict = await checkBookingLimits(ip, normalized);
    if (verdict !== 'ok') {
      const back = new URL('/book/confirm', request.url);
      back.searchParams.set('service', service);
      back.searchParams.set('doctor', doctor);
      back.searchParams.set('date', date);
      back.searchParams.set('start', start);
      back.searchParams.set('error', verdict === 'too_many_phone' ? 'limit' : 'busy');
      if (name) back.searchParams.set('name', name);
      if (phone) back.searchParams.set('phone', phone);
      return NextResponse.redirect(back, 303);
    }
  }

  const result = await createAppointment({
    serviceId: Number(service),
    doctorId: Number(doctor),
    date,
    startMin: Number(start),
    name,
    phone,
    email,
    notes,
  });

  if (!result.ok) {
    const back = new URL('/book/confirm', request.url);
    back.searchParams.set('service', service);
    back.searchParams.set('doctor', doctor);
    back.searchParams.set('date', date);
    back.searchParams.set('start', start);
    back.searchParams.set('error', result.error);
    if (name) back.searchParams.set('name', name);
    if (phone) back.searchParams.set('phone', phone);
    if (email) back.searchParams.set('email', email);
    if (notes) back.searchParams.set('notes', notes);
    return NextResponse.redirect(back, 303);
  }

  await recordBookingAttempt(ip, normalized);

  try {
    const pushed = await notifyNewBooking(result.token);
    console.log(
      `[notify] booking=${bookingRef(result.token)} telegram_ok=${pushed.ok} telegram_id=${pushed.messageId ?? '-'} error=${pushed.error ?? '-'}`,
    );
  } catch (error) {
    console.log(`[notify] booking=${bookingRef(result.token)} telegram_throw=${(error as Error).message}`);
  }

  const done = new URL('/book/done', request.url);
  done.searchParams.set('token', result.token);
  return NextResponse.redirect(done, 303);
}
