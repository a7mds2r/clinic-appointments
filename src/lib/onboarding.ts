import type { InlineButton } from './telegram';
import type { StaffRole } from './staff';

/** What a new person in the bot sees, and what each role gets after they are verified. */

export const ROLE_QUESTION = [
  'أهلاً بيك في بوت العيادة 👋',
  'قبل أي حاجة: انت الدكتور ولا السكرتير؟',
].join('\n');

export function roleButtons(): InlineButton[][] {
  return [
    [
      { text: '👨‍⚕️ أنا الدكتور', callback_data: 'role:doctor' },
      { text: '🗂 أنا السكرتير', callback_data: 'role:staff' },
    ],
  ];
}

export function phonePrompt(role: StaffRole): string {
  return role === 'doctor'
    ? 'تمام يا دكتور. اضغط الزرار اللي تحت وابعتلي رقمك من نفس الموبايل ده، عشان أتأكد إنك من فريق العيادة.'
    : 'تمام. اضغط الزرار اللي تحت وابعتلي رقمك من نفس الموبايل ده، عشان أتأكد إنك من فريق العيادة.';
}

export function contactKeyboard() {
  return {
    keyboard: [[{ text: '📱 ابعت رقمي', request_contact: true }]],
    resize_keyboard: true,
    one_time_keyboard: true,
  };
}

export function removeKeyboard() {
  return { remove_keyboard: true };
}

export function doctorWelcome(name: string): string {
  return [
    `أهلاً يا ${name} 👨‍⚕️`,
    '',
    'من دلوقتي البوت بيشتغل على مواعيدك انت بس:',
    '• كل حجز جديد عندك بيوصلك هنا، وتحته أزرار تأكيد / تأجيل / إلغاء / واتساب للمريض.',
    '• الصبح بيوصلك ملخص مواعيدك لليوم.',
    '• آخر اليوم بيوصلك ملخص النهاردة: حضر / غاب / ملغي / لسه مفتوح.',
    '',
    'المواعيد دي بتاعتك انت، ومحدش بيشوفها غيرك.',
  ].join('\n');
}

export function secretaryWelcome(name: string): string {
  return [
    `أهلاً يا ${name} 🗂`,
    '',
    'من دلوقتي انت مسؤول عن جدول العيادة كله:',
    '• كل حجز جديد بيوصلك هنا، وتحته أزرار تأكيد / تأجيل / إلغاء / واتساب للمريض.',
    '• الصبح بيوصلك جدول اليوم لكل الدكاترة.',
    '• آخر اليوم بيوصلك ملخص العيادة.',
    '',
    'أي تعديل بتعمله هنا بيتسجل باسمك في سجل العيادة.',
  ].join('\n');
}

export function welcomeFor(role: StaffRole, name: string): string {
  return role === 'doctor' ? doctorWelcome(name) : secretaryWelcome(name);
}

export function strangerRefusal(): string {
  return [
    'الرقم ده مش مسجل ضمن فريق العيادة، فمش هقدر أفتحلك المواعيد.',
    'لو انت من الفريق، كلم مسؤول العيادة يضيف رقمك، وبعدها ابعتلي رقمك تاني.',
  ].join('\n');
}

export function ownContactRefusal(): string {
  return [
    'مينفعش تبعت رقم حد تاني. لازم تبعت رقمك انت من الزرار اللي تحت.',
    'اضغط "📱 ابعت رقمي" تاني، وابعت الرقم من نفس الحساب ده.',
  ].join('\n');
}

export function staffHelp(role: StaffRole, name: string): string {
  return role === 'doctor'
    ? `أهلاً يا ${name} — مواعيدك بتوصلك هنا أول ما تتحجز. الأزرار تحت كل إشعار هي كل اللي محتاجه.`
    : `أهلاً يا ${name} — جدول العيادة كله بيوصلك هنا، والأزرار تحت كل إشعار بتعدّل الحجز على طول.`;
}
