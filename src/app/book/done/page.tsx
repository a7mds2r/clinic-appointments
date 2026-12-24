import Link from 'next/link';
import { notFound } from 'next/navigation';
import { TopBar } from '@/components/chrome';
import { bookingRef } from '@/lib/booking';
import { getAppointmentByToken, getSettings } from '@/lib/data';
import { formatDateLong, formatTime } from '@/lib/tz';
import { prettyPhone } from '@/lib/phone';

export const dynamic = 'force-dynamic';

type Search = { token?: string };

export default async function DonePage({ searchParams }: { searchParams: Promise<Search> }) {
  const { token } = await searchParams;
  if (!token) notFound();

  const [appointment, settings] = await Promise.all([getAppointmentByToken(token), getSettings()]);
  if (!appointment) notFound();

  return (
    <div className="shell">
      <TopBar title={settings.name} />
      <div className="card center" style={{ marginTop: 8 }}>
        <div className="done-mark" aria-hidden="true">✓</div>
        <h2 style={{ margin: '0 0 6px', fontSize: 22 }}>تم الحجز</h2>
        <p className="muted small" style={{ marginTop: 0 }}>
          {settings.phone ? `لو حصل تغيير، كلم العيادة على ${settings.phone}.` : 'احتفظ برقم الحجز ده.'}
        </p>
        <div style={{ margin: '14px 0 6px' }}><span className="ref">{bookingRef(appointment.token)}</span></div>
        <p className="muted small" style={{ marginTop: 0 }}>رقم الحجز</p>

        <dl style={{ margin: '16px 0 0', textAlign: 'start' }}>
          <div className="summary-row"><dt>اليوم</dt><dd>{formatDateLong(appointment.appt_date)}</dd></div>
          <div className="summary-row"><dt>الميعاد</dt><dd>{formatTime(appointment.start_min)}</dd></div>
          <div className="summary-row"><dt>الدكتور</dt><dd>{appointment.doctor_name}</dd></div>
          <div className="summary-row"><dt>الخدمة</dt><dd>{appointment.service_name}</dd></div>
          <div className="summary-row"><dt>الاسم</dt><dd>{appointment.patient_name}</dd></div>
          <div className="summary-row"><dt>الموبايل</dt><dd dir="ltr">{prettyPhone(appointment.patient_phone)}</dd></div>
        </dl>
      </div>

      <div className="stack" style={{ marginTop: 14 }}>
        <a className="btn btn-outline" href={`/api/ics?token=${appointment.token}`}>أضف الميعاد للتقويم</a>
        <Link className="btn btn-outline" href={`/a/${appointment.token}`}>تفاصيل الحجز / إلغاء</Link>
        <Link className="btn btn-primary" href="/book">حجز ميعاد تاني</Link>
      </div>

      <p className="footer-note">
        احفظ اللينك اللي في صفحة التفاصيل عشان تقدر تلغي الميعاد لو اتغير ظرفك.
      </p>
    </div>
  );
}
