/**
 * Telegram notifications for the clinic side.
 * Same shape as the mail layer: one function, provider decided by env, so the
 * booking and digest code never talks to the network directly.
 */
export type TelegramResult = { ok: boolean; skipped?: boolean; error?: string; messageId?: number };

export function telegramConfigured(): boolean {
  return Boolean(process.env.TELEGRAM_BOT_TOKEN && process.env.TELEGRAM_CHAT_ID);
}

export function escapeHtml(value: string): string {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export async function sendTelegram(text: string): Promise<TelegramResult> {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  const chatId = process.env.TELEGRAM_CHAT_ID;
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
