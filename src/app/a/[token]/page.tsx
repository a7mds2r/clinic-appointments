import Link from 'next/link';
import { notFound } from 'next/navigation';
import { TopBar } from '@/components/chrome';
import { bookingRef } from '@/lib/booking';
import { STATUS_LABEL, getAppointmentByToken, getSettings } from '@/lib/data';
import { prettyPhone } from '@/lib/phone';
import { formatDateLong, formatTime, localNow } from '@/lib/tz';

export const dynamic = 'force-dynamic';

type Props = {
  params: Promise<{ token: string }>;
  searchParams: Promise<{ cancel?: string; cancelled?: string; error?: string }>;
};

const CANCEL_REASONS = ['ظرف طارئ', 'مش هقدر أجي', 'حجزت بالغلط', 'حجزت مع دكتور تاني'];

export default async function AppointmentPage({ params, searchParams }: Props) {
  const { token } = await params;
  const sp = await searchParams;
  const [appointment, settings] = await Promise.all([getAppointmentByToken(token), getSettings()]);
  if (!appointment) notFound();

  const today = localNow().date;
  const isFuture = appointment.appt_date >= today;
  const canCancel = isFuture && (appointment.status === 'booked' || appointment.status === 'confirmed');
  const showCancelForm = sp.cancel === '1' && canCancel;

  return (
    <div className="shell">
      <TopBar back="/" title={settings.name} />
      <h2 style={{ fontSize: 21, margin: '4px 0 12px' }}>تفاصيل الحجز</h2>

      {sp.cancelled === '1' ? <div className="alert alert-ok">تم إلغاء الحجز. الميعاد بقى متاح لغيره.</div> : null}
      {sp.error === 'past' ? <div className="alert alert-error">اليوم ده عدّى، مينفعش يتلغي من هنا. كلم العيادة.</div> : null}
      {sp.error === 'closed' ? <div className="alert alert-error">الحجز ده مقفول ومينفعش يتغير من هنا. كلم العيادة.</div> : null}

      <div className="card">
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 10 }}>
          <span className={`badge badge-${appointment.status}`}>{STATUS_LABEL[appointment.status]}</span>
          <span className="muted small">رقم الحجز {bookingRef(appointment.token)}</span>
        </div>
        <dl style={{ margin: 0 }}>
          <div className="summary-row"><dt>اليوم</dt><dd>{formatDateLong(appointment.appt_date)}</dd></div>
          <div className="summary-row"><dt>الميعاد</dt><dd>{formatTime(appointment.start_min)}</dd></div>
          <div className="summary-row"><dt>الدكتور</dt><dd>{appointment.doctor_name}</dd></div>
          <div className="summary-row"><dt>الخدمة</dt><dd>{appointment.service_name}</dd></div>
          <div className="summary-row"><dt>الاسم</dt><dd>{appointment.patient_name}</dd></div>
          <div className="summary-row"><dt>الموبايل</dt><dd dir="ltr">{prettyPhone(appointment.patient_phone)}</dd></div>
          {appointment.notes ? <div className="summary-row"><dt>ملاحظات</dt><dd>{appointment.notes}</dd></div> : null}
        </dl>
      </div>

      {appointment.status === 'cancelled' ? (
        <div className="alert alert-info" style={{ marginTop: 14 }}>
          الحجز ده ملغي{appointment.cancel_reason ? `: ${appointment.cancel_reason}` : ''}. لو محتاج ميعاد تاني، احجز من الأول.
        </div>
      ) : null}

      {canCancel ? (
        showCancelForm ? (
          <form action="/api/cancel" method="post" className="card" style={{ marginTop: 14 }}>
            <input type="hidden" name="token" value={appointment.token} />
            <div className="field">
              <label htmlFor="reason">سبب الإلغاء</label>
              <select id="reason" name="reason" defaultValue={CANCEL_REASONS[0]}>
                {CANCEL_REASONS.map((reason) => (
                  <option key={reason} value={reason}>{reason}</option>
                ))}
              </select>
            </div>
            <div className="btn-row">
              <button type="submit" className="btn btn-danger">أيوة، الغي الحجز</button>
              <Link href={`/a/${appointment.token}`} className="btn btn-outline">لا، سيب الحجز</Link>
            </div>
          </form>
        ) : (
          <div className="stack" style={{ marginTop: 14 }}>
            <Link href={`/a/${appointment.token}?cancel=1`} className="btn btn-outline">إلغاء الحجز</Link>
            {settings.phone ? (
              <a href={`tel:${settings.phone}`} className="btn btn-outline">كلم العيادة</a>
            ) : null}
          </div>
        )
      ) : null}

      <p className="footer-note">
        احتفظ باللينك ده. تقدر تفتحه في أي وقت تشوف حالة الحجز أو تلغيه.
      </p>
    </div>
  );
}
