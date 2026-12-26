/**
 * One small mail layer. The rest of the app only calls sendMail(), so swapping
 * the provider (Resend -> Brevo -> WhatsApp Business) never touches booking logic.
 */
export type Mail = { to: string; subject: string; text: string; html?: string };
export type MailResult = { ok: boolean; provider: string; id?: string; error?: string };

export type Provider = 'resend' | 'brevo' | 'console';

export function mailProvider(): Provider {
  const explicit = (process.env.MAIL_PROVIDER || '').toLowerCase();
  if (explicit === 'resend' || explicit === 'brevo' || explicit === 'console') return explicit;
  if (process.env.RESEND_API_KEY) return 'resend';
  if (process.env.BREVO_API_KEY) return 'brevo';
  return 'console';
}

export function mailFrom(): string {
  return process.env.MAIL_FROM || 'onboarding@resend.dev';
}

export function mailConfigured(): boolean {
  return mailProvider() !== 'console';
}

function toHtml(text: string): string {
  const escaped = text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
  return `<div dir="rtl" style="font-family:'Segoe UI',Tahoma,sans-serif;font-size:16px;line-height:1.9;color:#0b1f24;white-space:pre-wrap">${escaped}</div>`;
}

export async function sendMail(mail: Mail): Promise<MailResult> {
  const provider = mailProvider();
  const html = mail.html ?? toHtml(mail.text);

  if (provider === 'console') {
    const masked = mail.to.replace(/^(.)[^@]*(@.*)$/, '$1***$2');
    console.log(`[mail:console] to=${masked} subject=${mail.subject}`);
    return { ok: true, provider, id: 'console' };
  }

  try {
    if (provider === 'resend') {
      const response = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ from: mailFrom(), to: [mail.to], subject: mail.subject, text: mail.text, html }),
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) return { ok: false, provider, error: body?.message || `HTTP ${response.status}` };
      return { ok: true, provider, id: body?.id };
    }

    const response = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: {
        'api-key': String(process.env.BREVO_API_KEY),
        'Content-Type': 'application/json',
        accept: 'application/json',
      },
      body: JSON.stringify({
        sender: { email: mailFrom(), name: process.env.MAIL_FROM_NAME || 'العيادة' },
        to: [{ email: mail.to }],
        subject: mail.subject,
        textContent: mail.text,
        htmlContent: html,
      }),
    });
    const body = await response.json().catch(() => ({}));
    if (!response.ok) return { ok: false, provider, error: body?.message || `HTTP ${response.status}` };
    return { ok: true, provider, id: body?.messageId };
  } catch (error) {
    return { ok: false, provider, error: (error as Error).message };
  }
}
