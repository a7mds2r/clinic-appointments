import Link from 'next/link';
import { Steps, TopBar } from '@/components/chrome';
import { getServices } from '@/lib/data';

export const dynamic = 'force-dynamic';

export default async function ChooseServicePage() {
  const services = await getServices();

  return (
    <div className="shell">
      <TopBar back="/" title="حجز ميعاد" />
      <Steps total={4} current={1} />
      <h2 style={{ fontSize: 21, margin: '4px 0 4px' }}>محتاج إيه؟</h2>
      <p className="muted small" style={{ marginTop: 0, marginBottom: 16 }}>اختار الخدمة الأول.</p>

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
    </div>
  );
}
