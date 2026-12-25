import { NextResponse } from 'next/server';
import { sendDaySummary, sendReminders } from '@/lib/notify';
import { addDaysISO, isISODate, localNow } from '@/lib/tz';

export const dynamic = 'force-dynamic';

function authorized(request: Request): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return true;
  const header = request.headers.get('authorization') ?? '';
  const url = new URL(request.url);
  return header === `Bearer ${secret}` || url.searchParams.get('key') === secret;
}

/**
 * The evening run. One cron slot covers two jobs because the free plan allows
 * only two cron jobs per project and both were already taken:
 *   - tomorrow's patient reminders
 *   - today's end-of-day summary for the clinic
 */
export async function GET(request: Request) {
  if (!authorized(request)) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });

  const params = new URL(request.url).searchParams;
  const today = localNow().date;
  const summaryDate = isISODate(params.get('date')) ? String(params.get('date')) : today;
  const reminderDate = isISODate(params.get('reminders'))
    ? String(params.get('reminders'))
    : addDaysISO(summaryDate, 1);

  const reminders = await sendReminders(reminderDate);
  const day = await sendDaySummary(summaryDate);

  return NextResponse.json({
    summaryDate,
    reminderDate,
    reminders,
    daySummary: {
      total: day.summary.total,
      attended: day.summary.attended,
      noShow: day.summary.noShow,
      cancelled: day.summary.cancelled,
      pending: day.summary.pending,
      telegramSent: day.telegram.ok && !day.telegram.skipped,
      telegramMessageId: day.telegram.messageId,
      telegramError: day.telegram.error,
    },
  });
}
