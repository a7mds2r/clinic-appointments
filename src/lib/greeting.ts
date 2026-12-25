import { q1 } from './db';
import { escapeHtml } from './telegram';

/** The doctor whose name the bot should use, taken from the clinic's own data. */
export async function greetingName(): Promise<string> {
  const doctor = await q1<{ name: string }>(
    'select name from doctors where active order by sort_order, id limit 1',
  );
  if (doctor?.name) return doctor.name;
  const clinic = await q1<{ name: string }>('select name from clinic_settings where id = 1');
  return clinic?.name ?? 'العيادة';
}

export function greetingMessage(name: string): string {
  return [
    `أهلاً يا ${escapeHtml(name)} 👋`,
    '',
    'أنا بوت العيادة. هبعتلك:',
    '• كل حجز جديد أول ما يتسجل — اسم المريض ورقمه والخدمة والميعاد.',
    '• ملخص مواعيدك كل صباح الساعة ٨.',
    '• ملخص آخر اليوم: مين حضر ومين لأ وكام واحد اتلغى.',
  ].join('\n');
}
