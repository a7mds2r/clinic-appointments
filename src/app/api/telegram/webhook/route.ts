import { NextResponse } from 'next/server';
import { greetingMessage, greetingName } from '@/lib/greeting';
import { rememberChat, sendTelegram } from '@/lib/telegram';

export const dynamic = 'force-dynamic';

type TelegramUpdate = {
  message?: {
    chat?: { id?: number | string; title?: string };
    from?: { first_name?: string };
    text?: string;
  };
};

/**
 * Telegram calls this when someone messages the bot. It records the chat so the
 * clinic's notifications know where to go, then answers with the greeting.
 */
export async function POST(request: Request) {
  const secret = process.env.TELEGRAM_WEBHOOK_SECRET;
  if (secret && request.headers.get('x-telegram-bot-api-secret-token') !== secret) {
    return NextResponse.json({ ok: false, error: 'unauthorized' }, { status: 401 });
  }

  let update: TelegramUpdate;
  try {
    update = (await request.json()) as TelegramUpdate;
  } catch {
    return NextResponse.json({ ok: true });
  }

  const chatId = update.message?.chat?.id;
  if (!chatId) return NextResponse.json({ ok: true });

  const chatKey = String(chatId);
  const isNew = await rememberChat(chatKey, update.message?.from?.first_name ?? update.message?.chat?.title ?? null);
  const text = update.message?.text ?? '';

  // Greet on /start always, and on the first message from a new chat.
  if (text.startsWith('/start') || isNew) {
    const result = await sendTelegram(greetingMessage(await greetingName()), chatKey);
    return NextResponse.json({ ok: true, greeted: true, messageId: result.messageId ?? null, error: result.error });
  }

  return NextResponse.json({ ok: true, greeted: false });
}
