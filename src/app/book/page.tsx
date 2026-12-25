import Link from 'next/link';
import WhatsAppFab from '@/components/whatsapp-fab';
import { Icon, Steps, TopBar, serviceIcon } from '@/components/chrome';
import { getServices } from '@/lib/data';

export const dynamic = 'force-dynamic';

export default async function ChooseServicePage() {
  const services = await getServices();

  return (
    <div className="wrap">
      <TopBar back="/" title="حجز ميعاد" />
      <Steps current={1} />
      <h1 style={{ fontSize: 24, fontWeight: 700, letterSpacing: '-0.02em' }}>محتاج إيه؟</h1>
      <p className="note" style={{ margin: '6px 0 18px' }}>اختار الخدمة، وبعدها هنعرضلك الدكاترة اللي بيقدموها.</p>

      {services.length === 0 ? (
        <div className="empty">
          <div className="empty-icon"><Icon name="inbox" size={28} /></div>
          لسه مفيش خدمات مضافة. كلم العيادة.
        </div>
      ) : (
        <div className="list">
          {services.map((service) => (
            <Link key={service.id} href={`/book/doctor?service=${service.id}`} className="row">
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
      <WhatsAppFab />
    </div>
  );
}
