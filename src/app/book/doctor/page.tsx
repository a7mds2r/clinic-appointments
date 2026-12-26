import Link from 'next/link';
import type { Metadata } from 'next';
import WhatsAppFab from '@/components/whatsapp-fab';
import { redirect } from 'next/navigation';
import { Icon, Steps, TopBar } from '@/components/chrome';
import { getClinicShape, getDoctors, getService } from '@/lib/data';

export const metadata: Metadata = {
  title: 'اختار الدكتور',
  description: 'اختار الدكتور اللي هتكشف عنده.',
  robots: { index: false, follow: true },
};

export const dynamic = 'force-dynamic';

type Search = { service?: string };

function initials(name: string): string {
  const clean = name.replace(/^د\.?\s*/, '').trim();
  const parts = clean.split(/\s+/).filter(Boolean);
  return (parts[0]?.[0] ?? '') + (parts[1]?.[0] ?? '');
}

export default async function ChooseDoctorPage({ searchParams }: { searchParams: Promise<Search> }) {
  const { service: serviceParam } = await searchParams;
  const serviceId = Number(serviceParam);
  const service = Number.isFinite(serviceId) ? await getService(serviceId) : null;
  if (!service) redirect('/book');

  const shape = await getClinicShape();
  // One doctor: no choice to make, go straight to the times.
  if (shape.solo && shape.doctor) {
    redirect(`/book/time?service=${service.id}&doctor=${shape.doctor.id}`);
  }

  const doctors = await getDoctors(service.id);

  return (
    <div className="wrap">
      <TopBar back="/book" title="حجز ميعاد" />
      <Steps current={2} />
      <h1 style={{ fontSize: 24, fontWeight: 700, letterSpacing: '-0.02em' }}>اختار الدكتور</h1>
      <p className="note" style={{ margin: '6px 0 18px' }}>{service.name}</p>

      {doctors.length === 0 ? (
        <div className="empty">
          <div className="empty-icon"><Icon name="user" size={28} /></div>
          مفيش دكتور متاح للخدمة دي دلوقتي. كلم العيادة.
        </div>
      ) : (
        <div className="list">
          {doctors.map((doctor) => (
            <Link
              key={doctor.id}
              href={`/book/time?service=${service.id}&doctor=${doctor.id}`}
              className="row"
            >
              <span
                className="tile"
                style={{ borderRadius: 999, fontWeight: 700, fontSize: 15, background: 'var(--brand)', color: '#fff', borderColor: 'var(--brand)' }}
                aria-hidden="true"
              >
                {initials(doctor.name)}
              </span>
              <span className="row-body">
                <span className="row-title">{doctor.name}</span>
                {doctor.specialty ? <span className="row-sub">{doctor.specialty}</span> : null}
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
