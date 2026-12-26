import Link from 'next/link';
import type { Metadata } from 'next';
import WhatsAppFab from '@/components/whatsapp-fab';
import { Icon, SOLO_STEP_NAMES, Steps, TopBar, serviceIcon } from '@/components/chrome';
import { getClinicShape, getServices, getServicesForDoctor } from '@/lib/data';

export const metadata: Metadata = {
  title: 'اختار الخدمة',
  description: 'اختار الخدمة اللي محتاجها واعرض المواعيد الفاضية في العيادة.',
  alternates: { canonical: '/book' },
};

export const dynamic = 'force-dynamic';

export default async function ChooseServicePage() {
  const shape = await getClinicShape();
  // A solo clinic only offers what its one doctor offers, so the list cannot
  // lead to a service that doctor does not perform.
  const services =
    shape.solo && shape.doctor ? await getServicesForDoctor(shape.doctor.id) : await getServices();
  const nextHref = (serviceId: number) =>
    shape.solo && shape.doctor
      ? `/book/time?service=${serviceId}&doctor=${shape.doctor.id}`
      : `/book/doctor?service=${serviceId}`;

  return (
    <div className="wrap">
      <TopBar back="/" title="حجز ميعاد" />
      <Steps current={1} labels={shape.solo ? SOLO_STEP_NAMES : undefined} />
      <h1 style={{ fontSize: 24, fontWeight: 700, letterSpacing: '-0.02em' }}>محتاج إيه؟</h1>
      <p className="note" style={{ margin: '6px 0 18px' }}>
        {shape.solo ? 'اختار الخدمة، وبعدها هتشوف المواعيد الفاضية.' : 'اختار الخدمة، وبعدها هنعرضلك الدكاترة اللي بيقدموها.'}
      </p>

      {services.length === 0 ? (
        <div className="empty">
          <div className="empty-icon"><Icon name="inbox" size={28} /></div>
          لسه مفيش خدمات مضافة. كلم العيادة.
        </div>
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
      <WhatsAppFab />
    </div>
  );
}
