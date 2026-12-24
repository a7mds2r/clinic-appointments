import Link from 'next/link';
import { getServices, getSettings, getWeekHours } from '@/lib/data';
import { formatTime, weekdayName } from '@/lib/tz';

export const dynamic = 'force-dynamic';

export default async function HomePage() {
  const [settings, services, hours] = await Promise.all([getSettings(), getServices(), getWeekHours()]);
  const hoursByDay = new Map(hours.map((row) => [Number(row.weekday), row]));

  return (
    <div className="shell">
      <div className="topbar">
        <div className="brand">
          <span className="brand-mark" aria-hidden="true">+</span>
          <span>{settings.name}</span>
        </div>
      </div>

      <section className="hero">
        <h1>احجز ميعادك من موبايلك</h1>
        <p>اختار الخدمة والدكتور والميعاد اللي يناسبك، والحجز يتأكد على طول من غير مكالمات ولا انتظار.</p>
        <Link href="/book" className="btn btn-light">احجز ميعاد</Link>
      </section>

      <div className="section-label">الخدمات</div>
      {services.length === 0 ? (
        <div className="empty">لسه مفيش خدمات مضافة. كلم العيادة.</div>
      ) : (
        services.map((service) => (
          <Link key={service.id} href={`/book/doctor?service=${service.id}`} className="option">
            <div className="option-main">
              <div className="option-title">{service.name}</div>
              {service.note ? <div className="option-sub">{service.note}</div> : null}
            </div>
            <span className="option-arrow" aria-hidden="true">‹</span>
          </Link>
        ))
      )}

      <div className="section-label">مواعيد العمل</div>
      <div className="card">
        <table className="hours">
          <tbody>
            {Array.from({ length: 7 }, (_, weekday) => {
              const row = hoursByDay.get(weekday);
              return (
                <tr key={weekday}>
                  <td>{weekdayName(weekday)}</td>
                  <td>{row ? `${formatTime(Number(row.start_min))} – ${formatTime(Number(row.end_min))}` : 'مقفول'}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <p className="muted small" style={{ margin: '10px 0 0' }}>
          المواعيد بتختلف من دكتور للتاني. المواعيد الفاضية بتظهرلك بالظبط في صفحة الحجز.
        </p>
      </div>

      {settings.phone || settings.address ? (
        <>
          <div className="section-label">العيادة</div>
          <div className="card stack">
            {settings.address ? <div>{settings.address}</div> : null}
            {settings.phone ? (
              <div>
                <a href={`tel:${settings.phone}`} className="btn btn-outline">
                  اتصل بالعيادة: {settings.phone}
                </a>
              </div>
            ) : null}
          </div>
        </>
      ) : null}

      <p className="footer-note">
        عايز تلغي ميعاد؟ افتح اللينك اللي ظهرلك وقت الحجز.
      </p>
    </div>
  );
}
