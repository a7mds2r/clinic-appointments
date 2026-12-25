import { NextResponse } from 'next/server';
import { createAppointment } from '@/lib/booking';
import { notifyNewBooking } from '@/lib/notify';

export async function POST(request: Request) {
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

  try {
    const pushed = await notifyNewBooking(result.token);
    console.log(
      `[notify] booking=${result.token} telegram_ok=${pushed.ok} telegram_id=${pushed.messageId ?? '-'} error=${pushed.error ?? '-'}`,
    );
  } catch (error) {
    console.log(`[notify] booking=${result.token} telegram_throw=${(error as Error).message}`);
  }

  const done = new URL('/book/done', request.url);
  done.searchParams.set('token', result.token);
  return NextResponse.redirect(done, 303);
}
