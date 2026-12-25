import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';

process.env.PGLITE_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'clinic-greet-'));
delete process.env.DATABASE_URL;
delete process.env.TELEGRAM_BOT_TOKEN;
delete process.env.TELEGRAM_CHAT_ID;

const { q } = await import('../src/lib/db');
const { greetingMessage, greetingName } = await import('../src/lib/greeting');
const { rememberChat, resolveChatId } = await import('../src/lib/telegram');

beforeAll(async () => {
  await q(`insert into clinic_settings (id, name, slot_minutes, booking_window_days, lead_minutes) values (1, 'عيادة النور', 20, 14, 60)`);
  await q(`insert into doctors (id, name, specialty, sort_order) values (1, 'د. سارة عبد الرحمن', 'أسنان', 0)`);
});

describe('الترحيب', () => {
  it('بياخد اسم الدكتور من بيانات العيادة', async () => {
    expect(await greetingName()).toBe('د. سارة عبد الرحمن');
  });

  it('بيتغير لو الاسم اتغير في الإعدادات', async () => {
    await q(`update doctors set name = 'د. هدى كمال' where id = 1`);
    expect(await greetingName()).toBe('د. هدى كمال');
    expect(greetingMessage(await greetingName())).toContain('د. هدى كمال');
    await q(`update doctors set name = 'د. سارة عبد الرحمن' where id = 1`);
  });

  it('الرسالة بتقول هيبعت إيه', () => {
    const text = greetingMessage('د. سارة');
    expect(text).toContain('أهلاً يا د. سارة');
    expect(text).toContain('كل حجز جديد');
    expect(text).toContain('ملخص مواعيدك كل صباح');
    expect(text).toContain('ملخص آخر اليوم');
  });

  it('بيهرّب الأسماء اللي فيها رموز', () => {
    expect(greetingMessage('د. <سارة>')).toContain('&lt;سارة&gt;');
  });
});

describe('الشات', () => {
  it('بيتسجل الشات ويرجع إنه جديد أول مرة بس', async () => {
    expect(await rememberChat('984791170', 'Eng Ahmed')).toBe(true);
    expect(await rememberChat('984791170', 'Eng Ahmed')).toBe(false);
  });

  it('لو مفيش chat id في الإعدادات بيستخدم آخر شات سجله الويبهوك', async () => {
    expect(await resolveChatId()).toBe('984791170');
  });
});
