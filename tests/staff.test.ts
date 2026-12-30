import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';

process.env.PGLITE_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'clinic-staff-'));
delete process.env.DATABASE_URL;
process.env.TELEGRAM_CHAT_ID = '900001';

const { q, q1 } = await import('../src/lib/db');
const {
  canActOn,
  clinicChats,
  doctorChat,
  isOwnContact,
  linkChat,
  panelActor,
  setPendingRole,
  pendingRole,
  staffByChat,
  staffByPhone,
  unlinkChat,
  validateStaffConfig,
} = await import('../src/lib/staff');
const { doctorWelcome, secretaryWelcome, strangerRefusal, roleButtons, welcomeFor } = await import('../src/lib/onboarding');

beforeAll(async () => {
  await q(`insert into doctors (id, name, specialty) values (1, 'د. سارة', 'أسنان'), (2, 'د. محمود', 'أطفال')`);
  await q(
    `insert into staff (id, name, phone, password_hash, role, doctor_id) values
       (1, 'سكرتيرة', '01000000001', 'x', 'staff', null),
       (2, 'د. سارة', '01000000002', 'x', 'doctor', 1)`,
  );
});

beforeEach(async () => {
  await q(`delete from telegram_chats`);
  await q(`update staff set telegram_chat_id = null`);
});

describe('التحقق من رقم الفريق', () => {
  it('بيتعرف على الرقم بصيغ مختلفة', async () => {
    expect((await staffByPhone('01000000002'))?.name).toBe('د. سارة');
    expect((await staffByPhone('+201000000002'))?.id).toBe(2);
    expect((await staffByPhone('00201000000002'))?.id).toBe(2);
  });

  it('رقم مش في القائمة بيترجع فاضي', async () => {
    expect(await staffByPhone('01199999999')).toBeNull();
  });

  it('ربط الشات بموظف وبعدها الشات بيتعرف عليه', async () => {
    await linkChat('555001', 2);
    const member = await staffByChat('555001');
    expect(member?.role).toBe('doctor');
    expect(member?.doctor_id).toBe(1);
    await unlinkChat('555001');
    expect(await staffByChat('555001')).toBeNull();
  });

  it('الدور بييجي من قاعدة البيانات مش من اختياره', async () => {
    await linkChat('555002', 1);
    const actor = await panelActor('555002');
    expect(actor?.kind).toBe('secretary');
  });

  it('شات المالك بيفضل مالك', async () => {
    expect(await panelActor('900001')).toEqual({ kind: 'owner', name: null });
  });

  it('شات مش متحقق منه مالوش صلاحية', async () => {
    expect(await panelActor('123456')).toBeNull();
  });

  it('بيحفظ الدور المؤقت لحد ما يبعت رقمه', async () => {
    await setPendingRole('555003', 'doctor');
    expect(await pendingRole('555003')).toBe('doctor');
    await linkChat('555003', 2);
    expect(await pendingRole('555003')).toBeNull();
  });
});

describe('صلاحية الدكتور', () => {
  it('الدكتور بيمسك مرضاه بس', () => {
    const doctor = { kind: 'doctor' as const, staffId: 2, doctorId: 1, name: 'د. سارة' };
    expect(canActOn(doctor, { doctor_id: 1 })).toBe(true);
    expect(canActOn(doctor, { doctor_id: 2 })).toBe(false);
  });

  it('السكرتير والمالك بيمسكوا العيادة كلها', () => {
    expect(canActOn({ kind: 'secretary', staffId: 1, name: 'سكرتيرة' }, { doctor_id: 2 })).toBe(true);
    expect(canActOn({ kind: 'owner', name: null }, { doctor_id: 2 })).toBe(true);
  });
});

describe('مين بيوصله إيه', () => {
  it('إشعارات العيادة بتروح للمالك والسكرتارية', async () => {
    await linkChat('555010', 1);
    expect((await clinicChats()).sort()).toEqual(['555010', '900001']);
  });

  it('الدكتور ليه شات خاص بمواعيده', async () => {
    await linkChat('555011', 2);
    expect(await doctorChat(1)).toBe('555011');
    expect(await doctorChat(2)).toBeNull();
  });
});

describe('رسائل الدخول', () => {
  it('رسالة الدكتور مختلفة عن رسالة السكرتير', () => {
    const doctor = doctorWelcome('د. سارة');
    const secretary = secretaryWelcome('سكرتيرة');
    expect(doctor).toContain('د. سارة');
    expect(doctor).toContain('مواعيدك');
    expect(secretary).toContain('جدول العيادة');
    expect(secretary).not.toContain('مواعيدك انت');
    expect(welcomeFor('doctor', 'د. سارة')).toBe(doctor);
    expect(welcomeFor('staff', 'سكرتيرة')).toBe(secretary);
  });

  it('الرفض واضح ومفيهوش أي بيانات', () => {
    const text = strangerRefusal();
    expect(text).toContain('مش مسجل');
    expect(text).not.toContain('حجز');
  });

  it('أزرار الدور فيها خيارين بس', () => {
    const buttons = roleButtons();
    expect(buttons.flat().map((button) => button.callback_data)).toEqual(['role:doctor', 'role:staff']);
  });
});

describe('التحقق من إن الرقم بتاع اللي باعته', () => {
  it('بيقبل الكونتاكت اللي بتليجرام بيقول إنه بتاع صاحبه', () => {
    expect(isOwnContact({ user_id: 555 }, 555)).toBe(true);
    expect(isOwnContact({ user_id: '555' }, '555')).toBe(true);
  });

  it('بيرفض كونتاكت حد تاني حتى لو رقمه في قائمة الفريق', () => {
    // The attacker shares a card from their address book: Telegram reports the
    // other person's id, not the sender's.
    expect(isOwnContact({ user_id: 111 }, 999)).toBe(false);
  });

  it('بيرفض كونتاكت من غير user_id، أو من غير مرسل', () => {
    expect(isOwnContact({}, 999)).toBe(false);
    expect(isOwnContact({ user_id: 555 }, undefined)).toBe(false);
    expect(isOwnContact(undefined, 999)).toBe(false);
  });
});

describe('قائمة الفريق في الإعدادات', () => {
  const base = { name: 'أ', phone: '01000000001', password: 'clinic1234', role: 'staff' };

  it('بتقبل لحد خمسة', () => {
    const list = [1, 2, 3, 4, 5].map((n) => ({ ...base, phone: `0100000000${n}` }));
    expect(validateStaffConfig(list)).toEqual([]);
  });

  it('بترفض أكتر من خمسة', () => {
    const list = [1, 2, 3, 4, 5, 6].map((n) => ({ ...base, phone: `0100000000${n}` }));
    expect(validateStaffConfig(list).join(' ')).toContain('الحد الأقصى');
  });

  it('بترفض رقم مكرر أو رقم غلط أو دور غلط', () => {
    const problems = validateStaffConfig([
      { ...base, phone: '01000000001' },
      { ...base, phone: '01000000001' },
      { ...base, phone: '123' },
      { ...base, phone: '01000000009', role: 'admin' },
      { ...base, phone: '01000000008', password: '123' },
    ]);
    expect(problems.join(' ')).toContain('مكرر');
    expect(problems.join(' ')).toContain('مش مظبوط');
    expect(problems.join(' ')).toContain('doctor أو staff');
    expect(problems.join(' ')).toContain('كلمة السر');
  });
});
