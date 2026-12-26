/**
 * Telegram notifications for the clinic side.
 * Same shape as the mail layer: one function, provider decided by env, so the
 * booking and digest code never talks to the network directly.
 */
export type TelegramResult = { ok: boolean; skipped?: boolean; error?: string; messageId?: number };

export function telegramConfigured(): boolean {
  return Boolean(process.env.TELEGRAM_BOT_TOKEN);
}

/**
 * Where clinic notifications go: the configured chat id, or the last chat that
 * messaged the bot (recorded by the webhook), so the switch to a webhook keeps
 * booking alerts and digests working without another env change.
 */
export async function resolveChatId(): Promise<string | null> {
  const fromEnv = process.env.TELEGRAM_CHAT_ID;
  if (fromEnv) return fromEnv;
  try {
    const { q1 } = await import('./db');
    const row = await q1<{ chat_id: string }>(
      'select chat_id from telegram_chats order by last_seen_at desc limit 1',
    );
    return row ? String(row.chat_id) : null;
  } catch {
    return null;
  }
}

export async function rememberChat(chatId: string, name: string | null): Promise<boolean> {
  const { q } = await import('./db');
  const inserted = await q<{ chat_id: string }>(
    `insert into telegram_chats (chat_id, name) values ($1, $2)
     on conflict (chat_id) do update set name = coalesce(excluded.name, telegram_chats.name), last_seen_at = now()
     returning chat_id, (xmax = 0) as is_new`,
    [chatId, name],
  );
  return Boolean((inserted[0] as unknown as { is_new?: boolean })?.is_new);
}

export function escapeHtml(value: string): string {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export async function sendTelegram(
  text: string,
  targetChatId?: string,
  buttons?: InlineButton[][],
  keyboard?: Record<string, unknown>,
): Promise<TelegramResult> {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  const chatId = targetChatId ?? (await resolveChatId());
  if (!token || !chatId) {
    console.log(`[telegram:console] ${text.split('\n')[0]}`);
    return { ok: true, skipped: true };
  }
  try {
    const response = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: chatId,
        text,
        parse_mode: 'HTML',
        disable_web_page_preview: true,
        reply_markup: keyboard ?? (buttons && buttons.length ? { inline_keyboard: buttons } : undefined),
      }),
    });
    const body = (await response.json().catch(() => ({}))) as { ok?: boolean; description?: string; result?: { message_id?: number } };
    if (!response.ok || body?.ok === false) {
      return { ok: false, error: body?.description || `HTTP ${response.status}` };
    }
    return { ok: true, messageId: body?.result?.message_id };
  } catch (error) {
    return { ok: false, error: (error as Error).message };
  }
}

export type InlineButton = { text: string; callback_data?: string; url?: string };

export async function answerCallback(
  callbackQueryId: string,
  text: string,
  options: { alert?: boolean } = {},
): Promise<TelegramResult> {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!token) {
    console.log(`[telegram:console] answer "${text}"`);
    return { ok: true, skipped: true };
  }
  try {
    const response = await fetch(`https://api.telegram.org/bot${token}/answerCallbackQuery`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        callback_query_id: callbackQueryId,
        text,
        show_alert: Boolean(options.alert),
      }),
    });
    const body = (await response.json().catch(() => ({}))) as { ok?: boolean; description?: string };
    if (!response.ok || body?.ok === false) return { ok: false, error: body?.description || `HTTP ${response.status}` };
    return { ok: true };
  } catch (error) {
    return { ok: false, error: (error as Error).message };
  }
}

/** Rewrites the alert in place so the chat keeps one message per booking. */
export async function editMessage(
  chatId: string,
  messageId: number,
  text: string,
  buttons?: InlineButton[][],
): Promise<TelegramResult> {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!token || !messageId) return { ok: true, skipped: true };
  try {
    const response = await fetch(`https://api.telegram.org/bot${token}/editMessageText`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: chatId,
        message_id: messageId,
        text,
        parse_mode: 'HTML',
        disable_web_page_preview: true,
        reply_markup: buttons && buttons.length ? { inline_keyboard: buttons } : undefined,
      }),
    });
    const body = (await response.json().catch(() => ({}))) as { ok?: boolean; description?: string };
    if (!response.ok || body?.ok === false) return { ok: false, error: body?.description || `HTTP ${response.status}` };
    return { ok: true };
  } catch (error) {
    return { ok: false, error: (error as Error).message };
  }
}

/**
 * The owner's chat, only when it is configured on purpose.
 * Authorization never guesses: an unset TELEGRAM_CHAT_ID means nobody is the
 * owner, not "whoever messaged the bot first".
 */
export function ownerChatId(): string | null {
  const fromEnv = process.env.TELEGRAM_CHAT_ID;
  return fromEnv ? String(fromEnv) : null;
}

/** The one chat allowed to see and touch bookings: the configured clinic chat. */
export async function clinicChatId(): Promise<string | null> {
  const fromEnv = process.env.TELEGRAM_CHAT_ID;
  if (fromEnv) return String(fromEnv);
  try {
    const { q1 } = await import('./db');
    const row = await q1<{ chat_id: string }>(
      'select chat_id from telegram_chats order by created_at asc limit 1',
    );
    return row ? String(row.chat_id) : null;
  } catch {
    return null;
  }
}
