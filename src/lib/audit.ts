import { q, type Tx } from './db';
import type { Actor } from './panel';

/** Every change made to a booking, whoever made it and from where. */
export type AuditAction = 'booked' | 'confirm' | 'cancel' | 'postpone' | 'status';

export type AuditEntry = {
  appointmentId: number;
  ref?: string | null;
  action: AuditAction;
  fromStatus?: string | null;
  toStatus?: string | null;
  fromDate?: string | null;
  fromStart?: number | null;
  toDate?: string | null;
  toStart?: number | null;
  reason?: string | null;
  actor?: Actor | null;
};

export type AuditRow = {
  id: number;
  appointment_id: number;
  booking_ref: string | null;
  action: string;
  from_status: string | null;
  to_status: string | null;
  from_date: string | null;
  from_start: number | null;
  to_date: string | null;
  to_start: number | null;
  reason: string | null;
  actor_kind: string;
  actor_chat_id: string | null;
  actor_name: string | null;
  created_at: string;
};

export function auditStatement(entry: AuditEntry): { sql: string; params: unknown[] } {
  return {
    sql: `insert into appointment_events
            (appointment_id, booking_ref, action, from_status, to_status,
             from_date, from_start, to_date, to_start, reason,
             actor_kind, actor_chat_id, actor_name)
          values ($1, $2, $3, $4, $5, $6::date, $7, $8::date, $9, $10, $11, $12, $13)
          returning id`,
    params: [
      entry.appointmentId,
      entry.ref ?? null,
      entry.action,
      entry.fromStatus ?? null,
      entry.toStatus ?? null,
      entry.fromDate ?? null,
      entry.fromStart ?? null,
      entry.toDate ?? null,
      entry.toStart ?? null,
      (entry.reason ?? '').trim().slice(0, 200) || null,
      entry.actor?.kind ?? 'system',
      entry.actor?.chatId ?? null,
      entry.actor?.name ?? null,
    ],
  };
}

/** Insert inside an open transaction, so the change and its log commit together. */
export async function auditIn(tx: Tx, entry: AuditEntry): Promise<number> {
  const { sql, params } = auditStatement(entry);
  const rows = await tx.query<{ id: number }>(sql, params);
  return Number(rows[0]?.id ?? 0);
}

export async function logAppointmentEvent(entry: AuditEntry): Promise<number> {
  const { sql, params } = auditStatement(entry);
  const rows = await q<{ id: number }>(sql, params);
  return Number(rows[0]?.id ?? 0);
}

export async function appointmentHistory(appointmentId: number, limit = 10): Promise<AuditRow[]> {
  return q<AuditRow>(
    `select id, appointment_id, booking_ref, action, from_status, to_status,
            from_date::text as from_date, from_start, to_date::text as to_date, to_start,
            reason, actor_kind, actor_chat_id, actor_name, created_at::text as created_at
     from appointment_events
     where appointment_id = $1
     order by created_at desc, id desc
     limit $2`,
    [appointmentId, limit],
  );
}
