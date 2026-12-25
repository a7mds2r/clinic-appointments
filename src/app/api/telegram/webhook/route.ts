import { NextResponse } from 'next/server';
import { greetingMessage, greetingName } from '@/lib/greeting';
import { clinicChatId, answerCallback, editMessage, rememberChat, sendTelegram } from '@/lib/telegram';
import { applyStaffAction, postponeAppointment } from '@/lib/booking';
import { formatDateLong, formatTime } from '@/lib/tz';

export const dynamic = 'force-dynamic';

type TelegramUpdate = {
  message?: {
    chat?: { id?: number | string; title?: string };
    from?: { first_name?: string };
    text?: string;
  };
  callback_query?: {
    id: string;
    data?: string;
    message?: {
      chat?: { id?: number | string };
      message_id?: number;
      text?: string;
    };
  };
};

function authorized(request: Request): boolean {
  const secret = process.env.TELEGRAM_WEBHOOK_SECRET;
  if (!secret) return true;
  return request.headers.get('x-telegram-bot-api-secret-token') === secret;
}

async function handleCallback(update: TelegramUpdate): Promise<NextResponse> {
  const query = update.callback_query!;
  const chatId = String(query.message?.chat?.id ?? '');
  const allowed = await clinicChatId();

  // Only the clinic's own chat may touch bookings. Everyone else is refused here,
  // on the server, not merely hidden in the interface.
  if (!allowed || chatId !== allowed) {
    await answerCallback(query.id, 'مش مسموح');
    return NextResponse.json({ ok: false, error: 'forbidden' }, { status: 403 });
  }

  const [tag, action, rawId] = String(query.data ?? '').split(':');
  const id = Number(rawId);
  if (tag !== 'a' || !Number.isInteger(id)) {
    await answerCallback(query.id, 'طلب غير مفهوم');
    return NextResponse.json({ ok: false, error: 'bad payload' }, { status: 400 });
  }

  let reply = '';
  let line = '';

  if (action === 'confirm') {
    const done = await applyStaffAction(id, 'confirm');
    reply = done ? 'تم تأكيد الحجز' : 'الحجز مش موجود';
    line = done ? '✅ <b>اتأكد</b>' : '⚠️ الحجز مش موجود';
  } else if (action === 'cancel') {
    const done = await applyStaffAction(id, 'cancel', 'إلغاء من تليجرام');
    reply = done ? 'تم إلغاء الحجز' : 'الحجز مش موجود';
    line = done ? '✖️ <b>اتلغى</b> · الميعاد رجع متاح لغيره' : '⚠️ الحجز مش موجود';
  } else if (action === 'postpone') {
    const moved = await postponeAppointment(id);
    if (moved.ok) {
      reply = `اتأجل لـ ${formatDateLong(moved.date)} ${formatTime(moved.startMin)}`;
      line = `⏭ <b>اتأجل لـ ${formatDateLong(moved.date)} — ${formatTime(moved.startMin)}</b>`;
    } else {
      reply = moved.error === 'full' ? 'مفيش ميعاد فاضي قريب' : 'مينفعش يتأجل';
      line = `⚠️ ${reply}`;
    }
  } else {
    reply = 'طلب غير مفهوم';
    line = '⚠️ طلب غير مفهوم';
  }

  await answerCallback(query.id, reply);

  if (query.message?.message_id && query.message.text) {
    await editMessage(chatId, query.message.message_id, `${query.message.text}\n\n${line}`);
  }

  return NextResponse.json({ ok: true, action, appointmentId: id, reply });
}

/** Telegram calls this when someone messages the bot or taps a button. */
export async function POST(request: Request) {
  if (!authorized(request)) {
    return NextResponse.json({ ok: false, error: 'unauthorized' }, { status: 401 });
  }

  let update: TelegramUpdate;
  try {
    update = (await request.json()) as TelegramUpdate;
  } catch {
    return NextResponse.json({ ok: true });
  }

  if (update.callback_query) return handleCallback(update);

  const chatId = update.message?.chat?.id;
  if (!chatId) return NextResponse.json({ ok: true });

  const chatKey = String(chatId);
  const isNew = await rememberChat(chatKey, update.message?.from?.first_name ?? update.message?.chat?.title ?? null);
  const text = update.message?.text ?? '';
  const allowed = await clinicChatId();

  // A stranger who finds the bot gets told it is the clinic's, and nothing else.
  if (allowed && chatKey !== allowed) {
    await sendTelegram('البوت ده للعيادة بس. لو محتاج تحجز، استخدم لينك العيادة.', chatKey);
    return NextResponse.json({ ok: true, greeted: false, stranger: true });
  }

  if (text.startsWith('/start') || isNew) {
    const result = await sendTelegram(greetingMessage(await greetingName()), chatKey);
    return NextResponse.json({ ok: true, greeted: true, messageId: result.messageId ?? null });
  }

  return NextResponse.json({ ok: true, greeted: false });
}
