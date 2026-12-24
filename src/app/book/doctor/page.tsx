import Link from 'next/link';
import { redirect } from 'next/navigation';
import { Steps, TopBar } from '@/components/chrome';
import { getDoctors, getService } from '@/lib/data';

export const dynamic = 'force-dynamic';

type Search = { service?: string };

export default async function ChooseDoctorPage({ searchParams }: { searchParams: Promise<Search> }) {
  const { service: serviceParam } = await searchParams;
  const serviceId = Number(serviceParam);
  const service = Number.isFinite(serviceId) ? await getService(serviceId) : null;
  if (!service) redirect('/book');

  const doctors = await getDoctors(service.id);

  return (
    <div className="shell">
      <TopBar back="/book" title="حجز ميعاد" />
      <Steps total={4} current={2} />
      <h2 style={{ fontSize: 21, margin: '4px 0 4px' }}>اختار الدكتور</h2>
      <p className="muted small" style={{ marginTop: 0, marginBottom: 16 }}>{service.name}</p>

      {doctors.length === 0 ? (
        <div className="empty">مفيش دكتور متاح للخدمة دي دلوقتي. كلم العيادة.</div>
      ) : (
        doctors.map((doctor) => (
          <Link
            key={doctor.id}
            href={`/book/time?service=${service.id}&doctor=${doctor.id}`}
            className="option"
          >
            <div className="option-main">
              <div className="option-title">{doctor.name}</div>
              {doctor.specialty ? <div className="option-sub">{doctor.specialty}</div> : null}
            </div>
            <span className="option-arrow" aria-hidden="true">‹</span>
          </Link>
        ))
      )}
    </div>
  );
}
