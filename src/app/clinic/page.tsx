import Link from 'next/link';
import { requireStaff } from '@/lib/auth-server';
import { STATUS_LABEL, getDayAppointments, getDayStats, getSettings, type Appointment } from '@/lib/data';
import { isMobile, prettyPhone, whatsappNumber } from '@/lib/phone';
import { addDaysISO, formatDateLong, formatTime, isISODate, localNow, weekdayOfISO } from '@/lib/tz';

export const dynamic = 'force-dynamic';

type Search = { date?: string };

function ActionButton({ label, action, appointment, tone }: {
  label: string;
  action: string;
  appointment: Appointment;
  tone?: string;
}) {
  return (
    <form action="/api/clinic/action" method="post">
      <input type="hidden" name="id" value={appointment.id} />
      <input type="hidden" name="date" value={appointment.appt_date} />
      <input type="hidden" name="action" value={action} />
      <button type="submit" className={`btn btn-sm ${tone ?? 'btn-outline'}`}>{label}</button>
    </form>
  );
}

function AppointmentCard({ appointment, clinicName }: { appointment: Appointment; clinicName: string }) {
  const message = `مرحبًا ${appointment.patient_name}، ميعادك في ${clinicName} يوم ${formatDateLong(appointment.appt_date)} الساعة ${formatTime(appointment.start_min)} مع ${appointment.doctor_name}. للتأكيد رد بـ"تمام".`;
  const waLink = `https://wa.me/${whatsappNumber(appointment.patient_phone)}?text=${encodeURIComponent(message)}`;
  const canCancel = appointment.status === 'booked' || appointment.status === 'confirmed';

  return (
    <div className="appt">
      <div className="appt-main">
        <div className="appt-head">
          <span className="appt-time">{formatTime(appointment.start_min)}</span>
          <span className="appt-name">{appointment.patient_name}</span>
          <span className={`badge badge-${appointment.status}`}>{STATUS_LABEL[appointment.status]}</span>
        </div>
        <div className="appt-meta">
          {appointment.service_name} · {appointment.doctor_name} ·{' '}
          <a href={`tel:${appointment.patient_phone}`} dir="ltr">{prettyPhone(appointment.patient_phone)}</a>
          {' '}· رقم {appointment.token.slice(0, 6).toUpperCase()}
          {appointment.notes ? ` · ملاحظات: ${appointment.notes}` : ''}
          {appointment.status === 'cancelled' && appointment.cancel_reason ? ` · سبب الإلغاء: ${appointment.cancel_reason}` : ''}
        </div>
      </div>
      <div className="appt-actions">
        {appointment.status === 'booked' ? <ActionButton label="تأكيد" action="confirm" appointment={appointment} tone="btn-primary" /> : null}
        {appointment.status === 'booked' || appointment.status === 'confirmed' ? (
          <>
            <ActionButton label="خلص" action="complete" appointment={appointment} />
            <ActionButton label="مفيش حضور" action="no_show" appointment={appointment} />
          </>
        ) : null}
        {appointment.status === 'cancelled' || appointment.status === 'no_show' ? (
          <ActionButton label="إرجاع" action="reopen" appointment={appointment} />
        ) : null}
        {isMobile(appointment.patient_phone) ? (
          <a href={waLink} target="_blank" rel="noreferrer" className="btn btn-sm btn-outline">واتساب</a>
        ) : null}
        {canCancel ? (
          <details style={{ display: 'inline-block' }}>
            <summary className="btn btn-sm btn-outline" style={{ listStyle: 'none' }}>إلغاء</summary>
            <form action="/api/clinic/action" method="post" style={{ marginTop: 8, display: 'flex', gap: 6 }}>
              <input type="hidden" name="id" value={appointment.id} />
              <input type="hidden" name="date" value={appointment.appt_date} />
              <input type="hidden" name="action" value="cancel" />
              <input
                name="reason"
                placeholder="سبب الإلغاء"
                style={{ padding: '6px 10px', borderRadius: 8, border: '1px solid #e2e8f0', fontFamily: 'inherit' }}
              />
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
  await requireStaff(`/clinic?date=${date}`);

  const [settings, appointments, stats] = await Promise.all([
    getSettings(),
    getDayAppointments(date),
    getDayStats(date),
  ]);

  const prev = addDaysISO(date, -1);
  const next = addDaysISO(date, 1);
  const active = appointments.filter((appointment) => appointment.status !== 'cancelled');

  return (
    <div className="shell-wide">
      <div className="topbar">
        <div className="brand">
          <span className="brand-mark" aria-hidden="true">+</span>
          <span>{settings.name}</span>
        </div>
        <div className="topbar-spacer" />
        <Link href="/book" className="btn btn-sm btn-outline">صفحة الحجز</Link>
        <form action="/api/clinic/logout" method="post">
          <button type="submit" className="btn btn-sm btn-outline">خروج</button>
        </form>
      </div>

      <div className="clinic-toolbar">
        <Link href={`/clinic?date=${prev}`} className="btn btn-sm btn-outline">‹ اليوم اللي قبله</Link>
        <div className="clinic-date">{formatDateLong(date)}</div>
        <Link href={`/clinic?date=${next}`} className="btn btn-sm btn-outline">اليوم اللي بعده ›</Link>
        {date !== today ? <Link href="/clinic" className="btn btn-sm btn-primary">النهاردة</Link> : null}
        <div className="topbar-spacer" />
        <form action="/clinic" method="get" style={{ display: 'flex', gap: 6 }}>
          <input
            type="date"
            name="date"
            defaultValue={date}
            style={{ padding: '8px 10px', borderRadius: 10, border: '1px solid #e2e8f0', fontFamily: 'inherit' }}
          />
          <button type="submit" className="btn btn-sm btn-outline">روح</button>
        </form>
      </div>

      <div className="stats">
        <div className="stat"><div className="stat-num">{stats.total}</div><div className="stat-label">إجمالي الحجوزات</div></div>
        <div className="stat"><div className="stat-num">{stats.active}</div><div className="stat-label">مستنية تأكيد</div></div>
        <div className="stat"><div className="stat-num">{stats.confirmed}</div><div className="stat-label">مؤكدة</div></div>
        <div className="stat"><div className="stat-num">{stats.done}</div><div className="stat-label">خلصت</div></div>
        <div className="stat"><div className="stat-num">{stats.cancelled}</div><div className="stat-label">ملغية</div></div>
      </div>

      {active.length === 0 ? (
        <div className="empty">
          مفيش مواعيد في اليوم ده.
          <div className="small" style={{ marginTop: 8 }}>
            <Link href="/book">افتح صفحة الحجز</Link> وجرب تحجز ميعاد.
          </div>
        </div>
      ) : (
        active.map((appointment) => (
          <AppointmentCard key={appointment.id} appointment={appointment} clinicName={settings.name} />
        ))
      )}

      {appointments.some((appointment) => appointment.status === 'cancelled') ? (
        <>
          <div className="section-label">حجوزات ملغية</div>
          {appointments.filter((appointment) => appointment.status === 'cancelled').map((appointment) => (
            <AppointmentCard key={appointment.id} appointment={appointment} clinicName={settings.name} />
          ))}
        </>
      ) : null}

      <p className="footer-note">
        الحجز الملغي بيرجّع الميعاد متاح تلقائيًا للمرضى. الصفحة بتتحدث مع كل تحميل.
      </p>
    </div>
  );
}
