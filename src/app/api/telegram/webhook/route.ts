import crypto from 'node:crypto';
import { NextResponse } from 'next/server';
import { greetingMessage, greetingName } from '@/lib/greeting';
import { answerCallback, editMessage, ownerChatId, rememberChat, sendTelegram, type TelegramResult } from '@/lib/telegram';
import { freeSlotsForPostpone, moveAppointment, runStaffAction } from '@/lib/booking';
import {
  appointmentMessage,
  panelButtons,
  postponeView,
  type Actor,
  type PanelEvent,
  type SlotChoice,
} from '@/lib/panel';
import { getAppointmentById, getSettings, STATUS_LABEL, type Appointment } from '@/lib/data';
import { formatDateLong, formatTime } from '@/lib/tz';
import {
  canActOn,
  isOwnContact,
  linkChat,
  panelActor,
  pendingRole,
  setPendingRole,
  staffByChat,
  staffByPhone,
  unlinkChat,
  type PanelActor,
  type StaffRole,
} from '@/lib/staff';
import {
  ROLE_QUESTION,
  contactKeyboard,
  ownContactRefusal,
  phonePrompt,
  removeKeyboard,
  roleButtons,
  staffHelp,
  strangerRefusal,
  welcomeFor,
} from '@/lib/onboarding';

export const dynamic = 'force-dynamic';

type TelegramUpdate = {
  message?: {
    chat?: { id?: number | string; title?: string };
    from?: { id?: number | string; first_name?: string };
    text?: string;
    contact?: { phone_number?: string; user_id?: number | string };
  };
  callback_query?: {
    id: string;
    data?: string;
    from?: { id?: number | string; first_name?: string };
    message?: {
      chat?: { id?: number | string };
      message_id?: number;
      text?: string;
    };
  };
};

/** What the doctor sees when the site did not confirm the write. */
const NOT_RECORDED = '⚠️ التعديل متسجلش في الموقع، جرّب تاني';

/**
 * Telegram sends the secret it was registered with on every call. With no
 * secret configured the endpoint stays shut: it can read and change bookings,
 * so an open webhook would be an open door, not a convenience.
 */
type WebhookAuth = { ok: true } | { ok: false; status: number; error: string };

function authorized(request: Request): WebhookAuth {
  const secret = process.env.TELEGRAM_WEBHOOK_SECRET;
  if (!secret) return { ok: false, status: 503, error: 'webhook_secret_not_configured' };
  const provided = request.headers.get('x-telegram-bot-api-secret-token') ?? '';
  const a = Buffer.from(provided);
  const b = Buffer.from(secret);
  const match = a.length === b.length && crypto.timingSafeEqual(a, b);
  return match ? { ok: true } : { ok: false, status: 401, error: 'unauthorized' };
}

const editedOk = (result: TelegramResult): boolean => result.ok || /not modified/i.test(result.error ?? '');
const deliveredOk = (result: TelegramResult): boolean => result.ok && !result.skipped;

function auditActor(actor: PanelActor, chatId: string, telegramName: string | null): Actor {
  if (actor.kind === 'owner') return { kind: 'owner', chatId, name: telegramName };
  return { kind: actor.kind === 'doctor' ? 'doctor' : 'staff', chatId, name: actor.name };
}

async function loadFor(actor: PanelActor, id: number) {
  const appointment = await getAppointmentById(id).catch(() => null);
  if (!appointment) return { ok: false as const, error: 'notfound' as const };
  if (!canActOn(actor, appointment)) return { ok: false as const, error: 'not_your_patient' as const, appointment };
  return { ok: true as const, appointment };
}

async function handleCallback(update: TelegramUpdate): Promise<NextResponse> {
  const query = update.callback_query!;
  const chatId = String(query.message?.chat?.id ?? '');
  const messageId = Number(query.message?.message_id ?? 0);
  const parts = String(query.data ?? '').split(':');

  /* -- onboarding runs before the staff check: this is how a chat becomes staff -- */
  if (parts[0] === 'role') {
    const role: StaffRole = parts[1] === 'doctor' ? 'doctor' : 'staff';
    await setPendingRole(chatId, role);
    const sent = await sendTelegram(phonePrompt(role), chatId, undefined, contactKeyboard());
    await answerCallback(query.id, 'تمام — ابعت رقمك من الزرار');
    return NextResponse.json({
      ok: true,
      action: 'role',
      role,
      delivered: deliveredOk(sent),
      messageId: sent.messageId ?? null,
    });
  }

  const actor = await panelActor(chatId);
  if (!actor) {
    await answerCallback(query.id, 'مش مسموح');
    return NextResponse.json({ ok: false, error: 'forbidden' }, { status: 403 });
  }

  const audit = auditActor(actor, chatId, query.from?.first_name ?? null);
  const settings = await getSettings();

  /* ------------------------------------------------ p:<id>:<date>:<start> */
  if (parts[0] === 'p') {
    const id = Number(parts[1]);
    const date = parts[2];
    const start = Number(parts[3]);
    if (!Number.isInteger(id) || !date || !Number.isInteger(start)) {
      await answerCallback(query.id, 'طلب غير مفهوم');
      return NextResponse.json({ ok: false, error: 'bad payload' }, { status: 400 });
    }

    const guard = await loadFor(actor, id);
    if (!guard.ok && guard.error === 'not_your_patient') {
      await answerCallback(query.id, 'الحجز ده مش عندك', { alert: true });
      return NextResponse.json({ ok: false, error: 'not_your_patient' }, { status: 403 });
    }

    const result = await moveAppointment(id, date, start, { actor: audit }).catch(() => ({
      ok: false as const,
      error: 'write_failed' as const,
    }));

    if (!result.ok) {
      if (result.error === 'busy') {
        const appointment = await getAppointmentById(id).catch(() => null);
        const slots = await freeSlotsForPostpone(id, 6).catch(() => [] as SlotChoice[]);
        if (appointment && slots.length && messageId) {
          await editMessage(
            chatId,
            messageId,
            postponeView(appointment, slots, settings.name),
            panelButtons(appointment, { slots }),
          );
        }
        await answerCallback(query.id, 'الميعاد ده اتحجز في نفس اللحظة. اختار ميعاد تاني', { alert: true });
        return NextResponse.json({ ok: false, error: 'busy', appointmentId: id });
      }
      if (result.error === 'write_failed') {
        await answerCallback(query.id, NOT_RECORDED, { alert: true });
        return NextResponse.json({ ok: false, error: 'write_failed' });
      }
      if (result.error === 'closed' || result.error === 'past') {
        const appointment = result.appointment ?? (await getAppointmentById(id).catch(() => null));
        if (appointment && messageId) {
          await editMessage(
            chatId,
            messageId,
            appointmentMessage(appointment, { event: 'sync', clinicName: settings.name }),
            panelButtons(appointment, { clinicName: settings.name }),
          );
        }
        await answerCallback(
          query.id,
          `الحالة في الموقع: ${STATUS_LABEL[appointment?.status ?? 'cancelled']} — مش هينفع يتأجل`,
          { alert: true },
        );
        return NextResponse.json({ ok: false, error: result.error, status: appointment?.status ?? null });
      }
      await answerCallback(query.id, 'الحجز مش موجود', { alert: true });
      return NextResponse.json({ ok: false, error: 'notfound' });
    }

    const at = new Date().toISOString();
    const edit = messageId
      ? await editMessage(
          chatId,
          messageId,
          appointmentMessage(result.appointment, {
            event: 'postpone',
            actor: audit,
            at,
            clinicName: settings.name,
            previous: result.previous,
          }),
          panelButtons(result.appointment, { clinicName: settings.name }),
        )
      : { ok: true, skipped: true };

    await answerCallback(
      query.id,
      `اتأجل لـ ${formatDateLong(result.appointment.appt_date)} ${formatTime(Number(result.appointment.start_min))}`,
    );
    return NextResponse.json({
      ok: true,
      action: 'postpone',
      appointmentId: id,
      date: result.appointment.appt_date,
      start: Number(result.appointment.start_min),
      status: result.appointment.status,
      edited: editedOk(edit),
      editError: edit.error ?? null,
    });
  }

  /* --------------------------------------------------- a:<action>:<id> */
  const action = parts[1];
  const id = Number(parts[2]);
  if (parts[0] !== 'a' || !Number.isInteger(id)) {
    await answerCallback(query.id, 'طلب غير مفهوم');
    return NextResponse.json({ ok: false, error: 'bad payload' }, { status: 400 });
  }

  const guard = await loadFor(actor, id);
  if (!guard.ok) {
    if (guard.error === 'not_your_patient') {
      await answerCallback(query.id, 'الحجز ده مش عندك', { alert: true });
      return NextResponse.json({ ok: false, error: 'not_your_patient' }, { status: 403 });
    }
    await answerCallback(query.id, 'الحجز مش موجود', { alert: true });
    return NextResponse.json({ ok: false, error: 'notfound' });
  }

  if (action === 'refresh') {
    const appointment: Appointment = guard.appointment;
    if (messageId) {
      await editMessage(
        chatId,
        messageId,
        appointmentMessage(appointment, { event: 'sync', clinicName: settings.name }),
        panelButtons(appointment, { clinicName: settings.name }),
      );
    }
    await answerCallback(query.id, `الحالة في الموقع: ${STATUS_LABEL[appointment.status]}`);
    return NextResponse.json({ ok: true, action: 'refresh', appointmentId: id, status: appointment.status });
  }

  if (action === 'postpone') {
    const appointment = guard.appointment;
    let slots: SlotChoice[] = [];
    try {
      slots = await freeSlotsForPostpone(id, 6);
    } catch {
      await answerCallback(query.id, NOT_RECORDED, { alert: true });
      return NextResponse.json({ ok: false, error: 'write_failed' });
    }
    if (!slots.length) {
      await answerCallback(query.id, 'مفيش مواعيد فاضية قريبة — كلم العيادة', { alert: true });
      return NextResponse.json({ ok: false, error: 'full', appointmentId: id });
    }
    const edit = messageId
      ? await editMessage(
          chatId,
          messageId,
          postponeView(appointment, slots, settings.name),
          panelButtons(appointment, { slots }),
        )
      : { ok: true, skipped: true };
    await answerCallback(query.id, 'اختار الميعاد الجديد من المواعيد الفاضية');
    return NextResponse.json({
      ok: true,
      action: 'postpone-slots',
      appointmentId: id,
      slots,
      edited: editedOk(edit),
    });
  }

  if (action === 'confirm' || action === 'cancel') {
    const result = await runStaffAction(id, action, {
      reason: action === 'cancel' ? 'إلغاء من تليجرام' : null,
      actor: audit,
    }).catch(() => ({ ok: false as const, error: 'write_failed' as const }));

    if (!result.ok) {
      if (result.error === 'write_failed') {
        // The site never confirmed the write: the message stays as it was.
        await answerCallback(query.id, NOT_RECORDED, { alert: true });
        return NextResponse.json({ ok: false, error: 'write_failed', appointmentId: id });
      }
      if (result.error === 'notfound') {
        await answerCallback(query.id, 'الحجز مش موجود', { alert: true });
        return NextResponse.json({ ok: false, error: 'notfound' });
      }
      // Already moved on the site: tell him the current state and resync the message.
      const appointment = result.appointment;
      let edited = false;
      if (appointment && messageId) {
        const edit = await editMessage(
          chatId,
          messageId,
          appointmentMessage(appointment, { event: 'sync', clinicName: settings.name }),
          panelButtons(appointment, { clinicName: settings.name }),
        );
        edited = editedOk(edit);
      }
      await answerCallback(
        query.id,
        `الحجز في الموقع: ${STATUS_LABEL[appointment?.status ?? 'booked']} — مفيش تغيير`,
        { alert: true },
      );
      return NextResponse.json({
        ok: false,
        error: result.error,
        appointmentId: id,
        status: appointment?.status ?? null,
        edited,
      });
    }

    const at = new Date().toISOString();
    const event: PanelEvent = action === 'confirm' ? 'confirm' : 'cancel';
    const edit = messageId
      ? await editMessage(
          chatId,
          messageId,
          appointmentMessage(result.appointment, { event, actor: audit, at, clinicName: settings.name }),
          panelButtons(result.appointment, { clinicName: settings.name }),
        )
      : { ok: true, skipped: true };

    await answerCallback(
      query.id,
      action === 'confirm' ? 'تم التأكيد في الموقع' : 'تم الإلغاء في الموقع — الميعاد رجع متاح',
    );
    return NextResponse.json({
      ok: true,
      action,
      appointmentId: id,
      status: result.appointment.status,
      edited: editedOk(edit),
      editError: edit.error ?? null,
    });
  }

  await answerCallback(query.id, 'طلب غير مفهوم');
  return NextResponse.json({ ok: false, error: 'bad payload' }, { status: 400 });
}

/** Telegram calls this when someone messages the bot or taps a button. */
export async function POST(request: Request) {
  const auth = authorized(request);
  if (!auth.ok) {
    if (auth.error === 'webhook_secret_not_configured') {
      console.error(
        '[telegram] TELEGRAM_WEBHOOK_SECRET is not set - refusing webhook calls. ' +
          'Set it in the environment and re-register the webhook with the same secret_token.',
      );
    }
    return NextResponse.json({ ok: false, error: auth.error }, { status: auth.status });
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
  const telegramName = update.message?.from?.first_name ?? update.message?.chat?.title ?? null;
  const isNew = await rememberChat(chatKey, telegramName);
  const text = update.message?.text ?? '';
  const owner = ownerChatId();

  /* The clinic owner's own chat keeps working exactly as before. */
  if (owner && chatKey === owner) {
    if (text.startsWith('/start') || isNew) {
      const result = await sendTelegram(greetingMessage(await greetingName()), chatKey);
      return NextResponse.json({ ok: true, greeted: true, messageId: result.messageId ?? null });
    }
    return NextResponse.json({ ok: true, greeted: false, owner: true });
  }

  /* Already verified: remind them what they get, and nothing about the clinic. */
  const member = await staffByChat(chatKey);
  if (member) {
    const sent = await sendTelegram(staffHelp(member.role as StaffRole, member.name), chatKey);
    return NextResponse.json({
      ok: true,
      staff: member.role,
      staffId: member.id,
      delivered: deliveredOk(sent),
      messageId: sent.messageId ?? null,
    });
  }

  /* The verification step: their own phone number, matched against the staff table. */
  const contact = update.message?.contact;
  if (contact?.phone_number) {
    // Telegram lets a user share any card from their address book, not only
    // their own number, so the phone alone proves nothing: anyone who knows a
    // staff member's number could share it and be linked as that person.
    // Only a contact Telegram reports as the sender's own account may link a
    // chat to a staff row. This is the only path that calls linkChat().
    const fromId = update.message?.from?.id;
    if (!isOwnContact(contact, fromId)) {
      const sent = await sendTelegram(ownContactRefusal(), chatKey, undefined, contactKeyboard());
      return NextResponse.json({
        ok: true,
        staff: false,
        refused: true,
        reason: 'not_own_contact',
        delivered: deliveredOk(sent),
        deliveryError: sent.error ?? null,
      });
    }

    const found = await staffByPhone(contact.phone_number);
    if (!found) {
      const sent = await sendTelegram(strangerRefusal(), chatKey, undefined, removeKeyboard());
      await unlinkChat(chatKey);
      return NextResponse.json({
        ok: true,
        staff: false,
        refused: true,
        delivered: deliveredOk(sent),
        deliveryError: sent.error ?? null,
      });
    }
    await linkChat(chatKey, found.id);
    const welcome = welcomeFor(found.role as StaffRole, found.name);
    const sent = await sendTelegram(welcome, chatKey, undefined, removeKeyboard());
    return NextResponse.json({
      ok: true,
      staff: found.role,
      staffId: found.id,
      doctorId: found.doctor_id,
      welcome,
      delivered: deliveredOk(sent),
      deliveryError: sent.error ?? null,
      messageId: sent.messageId ?? null,
    });
  }

  const pending = await pendingRole(chatKey);
  if (text.startsWith('/start') || isNew) {
    const sent = await sendTelegram(ROLE_QUESTION, chatKey, roleButtons());
    return NextResponse.json({
      ok: true,
      asked: 'role',
      delivered: deliveredOk(sent),
      messageId: sent.messageId ?? null,
    });
  }

  const sent = pending
    ? await sendTelegram(phonePrompt(pending), chatKey, undefined, contactKeyboard())
    : await sendTelegram(ROLE_QUESTION, chatKey, roleButtons());
  return NextResponse.json({
    ok: true,
    asked: pending ? 'phone' : 'role',
    delivered: deliveredOk(sent),
    messageId: sent.messageId ?? null,
  });
}
