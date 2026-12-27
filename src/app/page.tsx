import Link from 'next/link';
import type { Metadata } from 'next';
import WhatsAppFab from '@/components/whatsapp-fab';
import { Icon, TopBar, serviceIcon } from '@/components/chrome';
import { getClinicShape, getServices, getServicesForDoctor, getSettings, getWeekHours } from '@/lib/data';
import { formatTime, weekdayName } from '@/lib/tz';

export const metadata: Metadata = {
  alternates: { canonical: '/' },
};

/* The home page shows the clinic's name, services and opening hours, which
   change rarely, so it is cached for a minute instead of rendered per request.
   Booking, time selection and the clinic dashboard stay dynamic: they read
   live availability and must never serve a stale slot. */
export const revalidate = 60;

export default async function HomePage() {
  const [settings, hours, shape] = await Promise.all([
    getSettings(),
    getWeekHours(),
    getClinicShape(),
  ]);
  // A solo clinic only offers what its one doctor offers, so the list cannot
  // lead to a service that doctor does not perform.
  const services =
    shape.solo && shape.doctor ? await getServicesForDoctor(shape.doctor.id) : await getServices();
  const nextHref = (serviceId: number) =>
    shape.solo && shape.doctor
      ? `/book/time?service=${serviceId}&doctor=${shape.doctor.id}`
      : `/book/doctor?service=${serviceId}`;
  const hoursByDay = new Map(hours.map((row) => [Number(row.weekday), row]));
  const openDays = hours.length;

  return (
    <div className="wrap">
      <TopBar title={settings.name} />

      <section className="hero">
        <span className="hero-eyebrow">
          <Icon name="calendar" size={14} />
          حجز إلكتروني
        </span>
        <h1>ميعادك في العيادة،<br />من موبايلك في دقيقة</h1>
        <p>
          {shape.solo
            ? 'اختار الخدمة والميعاد اللي يناسبك. الحجز يتأكد على طول، وتقدر تلغيه في أي وقت من غير مكالمات.'
            : 'اختار الخدمة والدكتور والميعاد اللي يناسبك. الحجز يتأكد على طول، وتقدر تلغيه في أي وقت من غير مكالمات.'}
        </p>
        <div style={{ marginTop: 22 }}>
          <Link href="/book" className="btn btn-white">احجز ميعاد</Link>
        </div>
      </section>

      <div className="label">الخدمات</div>
      {services.length === 0 ? (
        <div className="empty">لسه مفيش خدمات مضافة. كلم العيادة.</div>
      ) : (
        <div className="list">
          {services.map((service) => (
            <Link key={service.id} href={nextHref(service.id)} className="row">
              <span className="tile"><Icon name={serviceIcon(service.name)} size={21} /></span>
              <span className="row-body">
                <span className="row-title">{service.name}</span>
                {service.note ? <span className="row-sub">{service.note}</span> : null}
              </span>
              <Icon name="chev" size={18} className="row-chev" />
            </Link>
          ))}
        </div>
      )}

      <div className="label">مواعيد العمل</div>
      <div className="card">
        <dl className="hours">
          {Array.from({ length: 7 }, (_, weekday) => {
            const row = hoursByDay.get(weekday);
            return (
              <div className="kv" key={weekday}>
                <dt>{weekdayName(weekday)}</dt>
                <dd className={row ? 'num' : ''} style={row ? undefined : { color: 'var(--muted)', fontWeight: 500 }}>
                  {row ? `من ${formatTime(Number(row.start_min))} لـ ${formatTime(Number(row.end_min))}` : 'مقفول'}
                </dd>
              </div>
            );
          })}
        </dl>
        <p className="note" style={{ marginTop: 12 }}>
          المواعيد بتختلف من دكتور للتاني، و{openDays} أيام في الأسبوع. المواعيد الفاضية بالظبط بتظهرلك في صفحة الحجز.
        </p>
      </div>

      {settings.phone || settings.address ? (
        <>
          <div className="label">العيادة</div>
          <div className="card stack-4">
            {settings.address ? (
              <div style={{ display: 'flex', gap: 10, alignItems: 'flex-start' }}>
                <span style={{ color: 'var(--brand)', marginTop: 3 }}><Icon name="inbox" size={18} /></span>
                <span>{settings.address}</span>
              </div>
            ) : null}
            {settings.phone ? (
              <a href={`tel:${settings.phone}`} className="btn btn-ghost">
                <Icon name="phone" size={17} />
                <span className="num">{settings.phone}</span>
              </a>
            ) : null}
          </div>
        </>
      ) : null}

      <p className="note center" style={{ marginTop: 30 }}>
        عايز تلغي ميعاد؟ افتح اللينك اللي ظهرلك وقت الحجز.
      </p>

      <footer className="site-foot">
        <span>{settings.name}</span>
        <span aria-hidden="true">·</span>
        <Link href="/privacy">سياسة الخصوصية</Link>
      </footer>
      <WhatsAppFab />
    </div>
  );
}
