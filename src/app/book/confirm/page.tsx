import Link from 'next/link';
import type { Metadata } from 'next';
import WhatsAppFab from '@/components/whatsapp-fab';
import { redirect } from 'next/navigation';
import { Icon, SOLO_STEP_NAMES, Steps, TopBar } from '@/components/chrome';
import { BOOKING_ERROR, freeSlots, type BookingError } from '@/lib/booking';
import { doctorOffersService, getClinicShape, getDoctor, getService, getSettings } from '@/lib/data';
import { formatDateLong, isISODate } from '@/lib/tz';

export const metadata: Metadata = {
  title: 'تأكيد الحجز',
  robots: { index: false, follow: false },
};

export const dynamic = 'force-dynamic';

type Search = {
  service?: string;
  doctor?: string;
  date?: string;
  start?: string;
  error?: string;
  name?: string;
  phone?: string;
  email?: string;
  notes?: string;
};

export default async function ConfirmPage({ searchParams }: { searchParams: Promise<Search> }) {
  const sp = await searchParams;
  const serviceId = Number(sp.service);
  const doctorId = Number(sp.doctor);
  const startMin = Number(sp.start);
  const date = isISODate(sp.date) ? sp.date : null;

  const [service, doctor] = await Promise.all([getService(serviceId), getDoctor(doctorId)]);
  if (!service || !doctor || !date || !Number.isFinite(startMin)) redirect('/book');
  if (!(await doctorOffersService(doctor.id, service.id))) redirect('/book');

  const [settings, shape] = await Promise.all([getSettings(), getClinicShape()]);
  const slots = await freeSlots(doctor.id, date);
  const chosen = slots.find((slot) => slot.start_min === startMin);

  const errorCode = typeof sp.error === 'string' ? (sp.error as BookingError) : null;
  const errorMessage = errorCode && BOOKING_ERROR[errorCode] ? BOOKING_ERROR[errorCode] : null;
  const backToTime = `/book/time?service=${service.id}&doctor=${doctor.id}&date=${date}`;

  if (!chosen) {
    return (
      <div className="wrap">
        <TopBar back={backToTime} title="حجز ميعاد" />
        <Steps current={shape.solo ? 3 : 4} labels={shape.solo ? SOLO_STEP_NAMES : undefined} />
        <div className="card center stack-4">
          <div style={{ color: 'var(--danger)', display: 'grid', placeItems: 'center' }}>
            <Icon name="clock" size={34} />
          </div>
          <div className="alert alert-error">الميعاد ده اتحجز قبل كده. اختار ميعاد تاني.</div>
          <Link href={backToTime} className="btn btn-primary">ارجع للمواعيد</Link>
        </div>
      </div>
    );
  }

  return (
    <div className="wrap">
      <TopBar back={backToTime} title="حجز ميعاد" />
      <Steps current={shape.solo ? 3 : 4} labels={shape.solo ? SOLO_STEP_NAMES : undefined} />
      <h1 style={{ fontSize: 24, fontWeight: 700, letterSpacing: '-0.02em', marginBottom: 16 }}>تأكيد الحجز</h1>

      <div className="receipt" style={{ marginBottom: 18 }}>
        <div className="receipt-head">
          <strong>{formatDateLong(date)}</strong>
          <span className="pill pill-booked">{chosen.time}</span>
        </div>
        <div className="receipt-body">
          <dl style={{ margin: 0 }}>
            <div className="kv"><dt>الدكتور</dt><dd>{doctor.name}</dd></div>
            <div className="kv"><dt>الخدمة</dt><dd>{service.name}</dd></div>
            <div className="kv"><dt>المدة</dt><dd className="num">{settings.slot_minutes} دقيقة</dd></div>
          </dl>
        </div>
      </div>

      {errorMessage ? <div className="alert alert-error" style={{ marginBottom: 16 }}>{errorMessage}</div> : null}

      <form action="/api/book" method="post">
        <input type="hidden" name="service" value={service.id} />
        <input type="hidden" name="doctor" value={doctor.id} />
        <input type="hidden" name="date" value={date} />
        <input type="hidden" name="start" value={chosen.start_min} />

        <div className="field">
          <label htmlFor="name">اسم المريض</label>
          <input className="input" id="name" name="name" required minLength={3} maxLength={80} defaultValue={sp.name ?? ''} autoComplete="name" placeholder="الاسم الثلاثي" />
        </div>
        <div className="field">
          <label htmlFor="phone">رقم الموبايل</label>
          <input
            className="input"
            id="phone"
            name="phone"
            required
            inputMode="tel"
            dir="ltr"
            placeholder="01xxxxxxxxx"
            defaultValue={sp.phone ?? ''}
            autoComplete="tel"
            style={{ textAlign: 'right' }}
          />
          <div className="hint">هنبعتلك عليه تأكيد الحجز وتفاصيل الميعاد.</div>
        </div>
        <div className="field">
          <label htmlFor="email">الإيميل <span style={{ color: 'var(--muted)', fontWeight: 500 }}>(اختياري)</span></label>
          <input
            className="input"
            id="email"
            name="email"
            type="email"
            dir="ltr"
            placeholder="you@example.com"
            defaultValue={sp.email ?? ''}
            autoComplete="email"
            style={{ textAlign: 'right' }}
          />
          <div className="hint">لو كتبته، هيوصلك تذكير بالميعاد قبلها بيوم، وفيه لينك الإلغاء.</div>
        </div>
        <div className="field">
          <label htmlFor="notes">ملاحظات <span style={{ color: 'var(--muted)', fontWeight: 500 }}>(اختياري)</span></label>
          <textarea className="input" id="notes" name="notes" maxLength={500} defaultValue={sp.notes ?? ''} placeholder="مثال: أول زيارة، أو ألم في الضرس الشمال" />
        </div>

        <button type="submit" className="btn btn-primary">تأكيد الحجز</button>
      </form>

      <p className="note center" style={{ marginTop: 18 }}>
        بالحجز أنت موافق إن العيادة تتواصل معاك على الرقم ده بخصوص الميعاد.
        {' '}
        <Link href="/privacy" style={{ color: 'var(--brand)', fontWeight: 600 }}>سياسة الخصوصية</Link>
      </p>
      <WhatsAppFab />
    </div>
  );
}
