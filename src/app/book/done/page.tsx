import Link from 'next/link';
import type { Metadata } from 'next';
import WhatsAppFab from '@/components/whatsapp-fab';
import { notFound } from 'next/navigation';
import { Icon, TopBar } from '@/components/chrome';
import { bookingRef } from '@/lib/booking';
import { getAppointmentByToken, getSettings } from '@/lib/data';
import { prettyPhone } from '@/lib/phone';
import { formatDateLong, formatTime } from '@/lib/tz';

export const metadata: Metadata = {
  title: 'تم الحجز',
  robots: { index: false, follow: false },
};

export const dynamic = 'force-dynamic';

type Search = { token?: string };

export default async function DonePage({ searchParams }: { searchParams: Promise<Search> }) {
  const { token } = await searchParams;
  if (!token) notFound();

  const [appointment, settings] = await Promise.all([getAppointmentByToken(token), getSettings()]);
  if (!appointment) notFound();

  return (
    <div className="wrap">
      <TopBar title={settings.name} />

      <div className="card center" style={{ paddingTop: 28 }}>
        <div
          style={{
            width: 64, height: 64, margin: '0 auto 16px',
            borderRadius: 999, display: 'grid', placeItems: 'center',
            background: 'var(--ok-50)', color: 'var(--ok)',
            border: '1px solid #c3e4d1',
          }}
        >
          <Icon name="check" size={30} />
        </div>
        <h1 style={{ fontSize: 22, fontWeight: 700, letterSpacing: '-0.02em' }}>تم الحجز</h1>
        <p className="note" style={{ marginTop: 6 }}>
          {settings.phone ? <>لو حصل تغيير، كلم العيادة: <bdi className="mono">{settings.phone}</bdi></> : 'احتفظ برقم الحجز ده.'}
        </p>
        <div style={{ margin: '18px 0 4px' }}><span className="ref-pill">{bookingRef(appointment.token)}</span></div>
        <p className="note" style={{ margin: 0 }}>رقم الحجز</p>
      </div>

      <div className="receipt" style={{ marginTop: 14 }}>
        <div className="receipt-head">
          <strong>{formatDateLong(appointment.appt_date)}</strong>
          <span className="pill pill-confirmed">{formatTime(appointment.start_min)}</span>
        </div>
        <div className="receipt-body">
          <dl style={{ margin: 0 }}>
            <div className="kv"><dt>الدكتور</dt><dd>{appointment.doctor_name}</dd></div>
            <div className="kv"><dt>الخدمة</dt><dd>{appointment.service_name}</dd></div>
            <div className="kv"><dt>الاسم</dt><dd>{appointment.patient_name}</dd></div>
            <div className="kv"><dt>الموبايل</dt><dd className="mono">{prettyPhone(appointment.patient_phone)}</dd></div>
          </dl>
        </div>
      </div>

      <div className="stack-3" style={{ marginTop: 16 }}>
        <a className="btn btn-ghost" href={`/api/ics?token=${appointment.token}`}>
          <Icon name="calendar" size={17} />
          أضف الميعاد للتقويم
        </a>
        <Link className="btn btn-ghost" href={`/a/${appointment.token}`}>
          <Icon name="clock" size={17} />
          تفاصيل الحجز أو الإلغاء
        </Link>
        <Link className="btn btn-primary" href="/book">حجز ميعاد تاني</Link>
      </div>

      <p className="note center" style={{ marginTop: 22 }}>
        احفظ صفحة التفاصيل عشان تقدر تلغي الميعاد لو اتغير ظرفك.
      </p>
      <WhatsAppFab />
    </div>
  );
}
