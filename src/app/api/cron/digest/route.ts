import { NextResponse } from 'next/server';
import { cronAuthorized } from '@/lib/cron-auth';
import { sendDigest } from '@/lib/notify';
import { isISODate, localNow } from '@/lib/tz';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const auth = cronAuthorized(request);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  const requested = new URL(request.url).searchParams.get('date');
  const date = isISODate(requested) ? requested : localNow().date;
  const report = await sendDigest(date);
  return NextResponse.json(report);
}
