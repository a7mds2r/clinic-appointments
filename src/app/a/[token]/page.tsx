import Link from 'next/link';
import type { Metadata } from 'next';
import WhatsAppFab from '@/components/whatsapp-fab';
import { notFound } from 'next/navigation';
import { Icon, StatusPill, TopBar } from '@/components/chrome';
import { bookingRef } from '@/lib/booking';
import { STATUS_LABEL, getAppointmentByToken, getSettings } from '@/lib/data';
import { prettyPhone } from '@/lib/phone';
import { formatDateLong, formatTime, localNow } from '@/lib/tz';

export const metadata: Metadata = {
  title: 'تفاصيل الحجز',
  robots: { index: false, follow: false },
};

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
    <div className="wrap">
      <TopBar back="/" title={settings.name} />
      <h1 style={{ fontSize: 24, fontWeight: 700, letterSpacing: '-0.02em', marginBottom: 14 }}>تفاصيل الحجز</h1>

      {sp.cancelled === '1' ? <div className="alert alert-ok" style={{ marginBottom: 14 }}>تم إلغاء الحجز. الميعاد بقى متاح لغيره.</div> : null}
      {sp.error === 'past' ? <div className="alert alert-error" style={{ marginBottom: 14 }}>اليوم ده عدّى، مينفعش يتلغي من هنا. كلم العيادة.</div> : null}
      {sp.error === 'closed' ? <div className="alert alert-error" style={{ marginBottom: 14 }}>الحجز ده مقفول ومينفعش يتغير من هنا. كلم العيادة.</div> : null}

      <div className="receipt">
        <div className="receipt-head">
          <strong>{formatDateLong(appointment.appt_date)}</strong>
          <StatusPill status={appointment.status} label={STATUS_LABEL[appointment.status]} />
        </div>
        <div className="receipt-body">
          <dl style={{ margin: 0 }}>
            <div className="kv"><dt>الميعاد</dt><dd className="num">{formatTime(appointment.start_min)}</dd></div>
            <div className="kv"><dt>الدكتور</dt><dd>{appointment.doctor_name}</dd></div>
            <div className="kv"><dt>الخدمة</dt><dd>{appointment.service_name}</dd></div>
            <div className="kv"><dt>الاسم</dt><dd>{appointment.patient_name}</dd></div>
            <div className="kv"><dt>الموبايل</dt><dd className="mono">{prettyPhone(appointment.patient_phone)}</dd></div>
            {appointment.notes ? <div className="kv"><dt>ملاحظات</dt><dd>{appointment.notes}</dd></div> : null}
            <div className="kv"><dt>رقم الحجز</dt><dd className="mono">{bookingRef(appointment.token)}</dd></div>
          </dl>
        </div>
      </div>

      {appointment.status === 'cancelled' ? (
        <div className="alert alert-info" style={{ marginTop: 14 }}>
          الحجز ده ملغي{appointment.cancel_reason ? `: ${appointment.cancel_reason}` : ''}. لو محتاج ميعاد تاني، احجز من الأول.
        </div>
      ) : null}

      {canCancel ? (
        showCancelForm ? (
          <form action="/api/cancel" method="post" className="card" style={{ marginTop: 16 }}>
            <input type="hidden" name="token" value={appointment.token} />
            <div className="field">
              <label htmlFor="reason">سبب الإلغاء</label>
              <select className="input" id="reason" name="reason" defaultValue={CANCEL_REASONS[0]}>
                {CANCEL_REASONS.map((reason) => (
                  <option key={reason} value={reason}>{reason}</option>
                ))}
              </select>
            </div>
            <div className="btn-row">
              <button type="submit" className="btn btn-danger">أيوة، الغي الحجز</button>
              <Link href={`/a/${appointment.token}`} className="btn btn-ghost">لا، سيب الحجز</Link>
            </div>
          </form>
        ) : (
          <div className="stack-3" style={{ marginTop: 16 }}>
            <Link href={`/a/${appointment.token}?cancel=1`} className="btn btn-ghost">إلغاء الحجز</Link>
            {settings.phone ? (
              <a href={`tel:${settings.phone}`} className="btn btn-ghost">
                <Icon name="phone" size={17} />
                كلم العيادة
              </a>
            ) : null}
          </div>
        )
      ) : null}

      <p className="note center" style={{ marginTop: 22 }}>
        احتفظ بالصفحة دي. تقدر تفتحها في أي وقت تشوف حالة الحجز أو تلغيه.
      </p>
      <WhatsAppFab />
    </div>
  );
}
