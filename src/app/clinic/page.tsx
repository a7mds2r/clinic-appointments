import Link from 'next/link';
import type { Metadata } from 'next';
import ThemeToggle from '@/components/theme-toggle';
import { Icon, StatusPill } from '@/components/chrome';
import { requireStaff } from '@/lib/auth-server';
import { STATUS_LABEL, getClinicShape, getDayAppointments, getDayStats, getSettings, type Appointment } from '@/lib/data';
import { isMobile, prettyPhone, whatsappNumber } from '@/lib/phone';
import { bookingRef } from '@/lib/ref';
import { addDaysISO, formatDateLong, formatTime, isISODate, localNow } from '@/lib/tz';

export const metadata: Metadata = {
  title: 'شاشة العيادة',
  robots: { index: false, follow: false },
};

export const dynamic = 'force-dynamic';

type Search = { date?: string; error?: string };

/** What the day view says when a staff action did not land. */
const ACTION_ERROR: Record<string, string> = {
  notfound: 'الحجز ده مش موجود.',
  closed: 'الحجز ده مقفول ومينفعش يتغير من هنا.',
  conflict: 'الميعاد ده اتحجز تاني، فمينفعش الحجز يرجع للميعاد القديم.',
  write_failed: 'التعديل متسجلش في الموقع. جرّب تاني.',
};

function Action({ label, action, appointment, tone, icon }: {
  label: string;
  action: string;
  appointment: Appointment;
  tone?: string;
  icon?: 'check' | 'plus';
}) {
  return (
    <form action="/api/clinic/action" method="post">
      <input type="hidden" name="id" value={appointment.id} />
      <input type="hidden" name="date" value={appointment.appt_date} />
      <input type="hidden" name="action" value={action} />
      <button type="submit" className={`btn btn-sm ${tone ?? 'btn-ghost'}`}>
        {icon ? <Icon name={icon} size={14} /> : null}
        {label}
      </button>
    </form>
  );
}

function AppointmentRow({ appointment, clinicName, solo = false }: { appointment: Appointment; clinicName: string; solo?: boolean }) {
  const who = solo ? '' : ` مع ${appointment.doctor_name}`;
  const message = `مرحبًا ${appointment.patient_name}، ميعادك في ${clinicName} يوم ${formatDateLong(appointment.appt_date)} الساعة ${formatTime(appointment.start_min)}${who}. للتأكيد رد بـ"تمام".`;
  const waLink = `https://wa.me/${whatsappNumber(appointment.patient_phone)}?text=${encodeURIComponent(message)}`;
  const open = appointment.status === 'booked' || appointment.status === 'confirmed';

  return (
    <div className="appt">
      <div className="appt-main">
        <div className="appt-top">
          <span className="appt-time">{formatTime(appointment.start_min)}</span>
          <span className="appt-name">{appointment.patient_name}</span>
          <StatusPill status={appointment.status} label={STATUS_LABEL[appointment.status]} />
        </div>
        <div className="appt-meta">
          {appointment.service_name} ·{solo ? ' ' : ` ${appointment.doctor_name} · `}{' '}
          <a href={`tel:${appointment.patient_phone}`} className="mono">{prettyPhone(appointment.patient_phone)}</a>
          {' '}· <span className="mono">{bookingRef(appointment.token)}</span>
          {appointment.notes ? <> · {appointment.notes}</> : null}
          {appointment.status === 'cancelled' && appointment.cancel_reason ? <> · سبب الإلغاء: {appointment.cancel_reason}</> : null}
        </div>
      </div>
      <div className="appt-actions">
        {appointment.status === 'booked' ? <Action label="تأكيد" action="confirm" appointment={appointment} tone="btn-primary" icon="check" /> : null}
        {open ? (
          <>
            <Action label="خلص" action="complete" appointment={appointment} />
            <Action label="مفيش حضور" action="no_show" appointment={appointment} />
          </>
        ) : null}
        {appointment.status === 'cancelled' || appointment.status === 'no_show' ? (
          <Action label="إرجاع" action="reopen" appointment={appointment} />
        ) : null}
        {isMobile(appointment.patient_phone) ? (
          <a href={waLink} target="_blank" rel="noreferrer" className="btn btn-sm btn-ghost" aria-label="رسالة واتساب">
            <Icon name="whatsapp" size={15} />
            واتساب
          </a>
        ) : null}
        {open ? (
          <details style={{ display: 'inline-block', position: 'relative' }}>
            <summary className="btn btn-sm btn-ghost" style={{ listStyle: 'none' }}>إلغاء</summary>
            <form
              action="/api/clinic/action"
              method="post"
              style={{
                marginTop: 8, display: 'flex', gap: 6, alignItems: 'center',
                background: 'var(--surface)', border: '1px solid var(--line)',
                borderRadius: 12, padding: 8, boxShadow: 'var(--shadow-2)',
              }}
            >
              <input type="hidden" name="id" value={appointment.id} />
              <input type="hidden" name="date" value={appointment.appt_date} />
              <input type="hidden" name="action" value="cancel" />
              <input name="reason" placeholder="سبب الإلغاء" className="input" style={{ padding: '8px 10px', minWidth: 150 }} />
              <button type="submit" className="btn btn-sm btn-danger">الغي</button>
            </form>
          </details>
        ) : null}
      </div>
    </div>
  );
}

export default async function ClinicDayPage({ searchParams }: { searchParams: Promise<Search> }) {
  const sp = await searchParams;
  const today = localNow().date;
  const date = isISODate(sp.date) ? sp.date : today;
  const staff = await requireStaff(`/clinic?date=${date}`);

  const [settings, appointments, stats, shape] = await Promise.all([
    getSettings(),
    getDayAppointments(date),
    getDayStats(date),
    getClinicShape(),
  ]);
  const solo = shape.solo;

  const prev = addDaysISO(date, -1);
  const next = addDaysISO(date, 1);
  const active = appointments.filter((appointment) => appointment.status !== 'cancelled');
  const cancelled = appointments.filter((appointment) => appointment.status === 'cancelled');

  return (
    <div className="wrap-wide">
      <header className="c-head">
        <div className="bar" style={{ paddingTop: 0 }}>
          <span className="brand">
            <span className="brand-mark"><Icon name="plus" size={18} /></span>
            <span className="brand-name">{settings.name}</span>
          </span>
          <span className="bar-spacer" />
          <span className="note hide-sm" style={{ marginInlineEnd: 4 }}>{staff.name}</span>
          <ThemeToggle />
          <Link href="/book" className="btn btn-sm btn-ghost hide-sm">صفحة الحجز</Link>
          <form action="/api/clinic/logout" method="post">
            <button type="submit" className="btn btn-sm btn-ghost">خروج</button>
          </form>
        </div>
        <div className="c-toolbar">
          <Link href={`/clinic?date=${prev}`} className="icon-btn" aria-label="اليوم السابق"><Icon name="back" size={17} /></Link>
          <span className="c-date">{formatDateLong(date)}</span>
          <Link href={`/clinic?date=${next}`} className="icon-btn" aria-label="اليوم التالي"><Icon name="chev" size={17} /></Link>
          {date !== today ? <Link href="/clinic" className="btn btn-sm btn-primary">النهاردة</Link> : null}
          <span className="bar-spacer" />
          <form action="/clinic" method="get" style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
            <input type="date" name="date" defaultValue={date} className="input" style={{ padding: '8px 10px', width: 'auto' }} />
            <button type="submit" className="btn btn-sm btn-ghost">روح</button>
          </form>
        </div>
      </header>

      {sp.error ? (
        <div className="alert alert-error" style={{ marginBottom: 14 }}>
          {ACTION_ERROR[sp.error] ?? 'حصلت مشكلة، جرّب تاني.'}
        </div>
      ) : null}

      <div className="statbar">
        <div className="stat"><div className="stat-n">{stats.total}</div><div className="stat-l">إجمالي الحجوزات</div></div>
        <div className="stat"><div className="stat-n">{stats.active}</div><div className="stat-l">مستنية تأكيد</div></div>
        <div className="stat"><div className="stat-n">{stats.confirmed}</div><div className="stat-l">مؤكدة</div></div>
        <div className="stat"><div className="stat-n">{stats.done}</div><div className="stat-l">خلصت</div></div>
        <div className="stat"><div className="stat-n">{stats.cancelled}</div><div className="stat-l">ملغية</div></div>
      </div>

      {active.length === 0 ? (
        <div className="empty">
          <div className="empty-icon"><Icon name="inbox" size={28} /></div>
          مفيش مواعيد في اليوم ده.
          <div className="note" style={{ marginTop: 8 }}>
            <Link href="/book" style={{ color: 'var(--brand)', fontWeight: 600 }}>افتح صفحة الحجز</Link> وجرب تحجز ميعاد.
          </div>
        </div>
      ) : (
        active.map((appointment) => (
          <AppointmentRow key={appointment.id} appointment={appointment} clinicName={settings.name} solo={solo} />
        ))
      )}

      {cancelled.length > 0 ? (
        <>
          <div className="label">حجوزات ملغية</div>
          {cancelled.map((appointment) => (
            <AppointmentRow key={appointment.id} appointment={appointment} clinicName={settings.name} solo={solo} />
          ))}
        </>
      ) : null}

      <p className="note center" style={{ marginTop: 28 }}>
        الحجز الملغي بيرجّع الميعاد متاح تلقائيًا للمرضى. الصفحة بتتحدث مع كل تحميل.
      </p>
    </div>
  );
}
