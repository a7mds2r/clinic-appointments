import Link from 'next/link';
import { redirect } from 'next/navigation';
import { Steps, TopBar } from '@/components/chrome';
import { BOOKING_ERROR, freeSlots, type BookingError } from '@/lib/booking';
import { doctorOffersService, getDoctor, getService, getSettings } from '@/lib/data';
import { formatDateLong, isISODate } from '@/lib/tz';

export const dynamic = 'force-dynamic';

type Search = {
  service?: string;
  doctor?: string;
  date?: string;
  start?: string;
  error?: string;
  name?: string;
  phone?: string;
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

  const settings = await getSettings();
  const slots = await freeSlots(doctor.id, date);
  const chosen = slots.find((slot) => slot.start_min === startMin);

  const errorCode = typeof sp.error === 'string' ? (sp.error as BookingError) : null;
  const errorMessage = errorCode && BOOKING_ERROR[errorCode] ? BOOKING_ERROR[errorCode] : null;
  const backToTime = `/book/time?service=${service.id}&doctor=${doctor.id}&date=${date}`;

  if (!chosen) {
    return (
      <div className="shell">
        <TopBar back={backToTime} title="حجز ميعاد" />
        <Steps total={4} current={4} />
        <div className="card center">
          <div className="alert alert-error" style={{ marginBottom: 16 }}>
            الميعاد ده اتحجز قبل كده. اختار ميعاد تاني.
          </div>
          <Link href={backToTime} className="btn btn-primary">ارجع للمواعيد</Link>
        </div>
      </div>
    );
  }

  return (
    <div className="shell">
      <TopBar back={backToTime} title="حجز ميعاد" />
      <Steps total={4} current={4} />
      <h2 style={{ fontSize: 21, margin: '4px 0 12px' }}>تأكيد الحجز</h2>

      <div className="card" style={{ marginBottom: 14 }}>
        <dl style={{ margin: 0 }}>
          <div className="summary-row"><dt>اليوم</dt><dd>{formatDateLong(date)}</dd></div>
          <div className="summary-row"><dt>الميعاد</dt><dd>{chosen.time}</dd></div>
          <div className="summary-row"><dt>الدكتور</dt><dd>{doctor.name}</dd></div>
          <div className="summary-row"><dt>الخدمة</dt><dd>{service.name}</dd></div>
          <div className="summary-row"><dt>المدة</dt><dd>{settings.slot_minutes} دقيقة</dd></div>
        </dl>
      </div>

      {errorMessage ? <div className="alert alert-error">{errorMessage}</div> : null}

      <form action="/api/book" method="post" className="card">
        <input type="hidden" name="service" value={service.id} />
        <input type="hidden" name="doctor" value={doctor.id} />
        <input type="hidden" name="date" value={date} />
        <input type="hidden" name="start" value={chosen.start_min} />

        <div className="field">
          <label htmlFor="name">اسم المريض</label>
          <input id="name" name="name" required minLength={3} maxLength={80} defaultValue={sp.name ?? ''} autoComplete="name" />
        </div>
        <div className="field">
          <label htmlFor="phone">رقم الموبايل</label>
          <input
            id="phone"
            name="phone"
            required
            inputMode="tel"
            dir="ltr"
            placeholder="01xxxxxxxxx"
            defaultValue={sp.phone ?? ''}
            autoComplete="tel"
          />
          <div className="hint">عليه هنبعتلك تأكيد الحجز.</div>
        </div>
        <div className="field">
          <label htmlFor="notes">ملاحظات (اختياري)</label>
          <textarea id="notes" name="notes" maxLength={500} defaultValue={sp.notes ?? ''} />
        </div>

        <button type="submit" className="btn btn-primary">تأكيد الحجز</button>
      </form>

      <p className="footer-note">بالحجز أنت موافق إن العيادة تتواصل معاك على الرقم ده بخصوص الميعاد.</p>
    </div>
  );
}
