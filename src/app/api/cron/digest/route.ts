import { NextResponse } from 'next/server';
import { sendDigest } from '@/lib/notify';
import { isISODate, localNow } from '@/lib/tz';

export const dynamic = 'force-dynamic';

function authorized(request: Request): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return true;
  const header = request.headers.get('authorization') ?? '';
  const url = new URL(request.url);
  return header === `Bearer ${secret}` || url.searchParams.get('key') === secret;
}

export async function GET(request: Request) {
  if (!authorized(request)) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  const requested = new URL(request.url).searchParams.get('date');
  const date = isISODate(requested) ? requested : localNow().date;
  const report = await sendDigest(date);
  return NextResponse.json(report);
}
