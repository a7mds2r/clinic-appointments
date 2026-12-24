import Link from 'next/link';
import { redirect } from 'next/navigation';
import { Steps, TopBar } from '@/components/chrome';
import {
  doctorOffersService,
  getDoctor,
  getService,
  getSettings,
  getTakenInRange,
  getWeekRanges,
  minStartFor,
} from '@/lib/data';
import { slotsForDay, type Slot } from '@/lib/slots';
import { addDaysISO, formatDateLong, isISODate, localNow, weekdayOfISO, weekdayName } from '@/lib/tz';

export const dynamic = 'force-dynamic';

type Search = { service?: string; doctor?: string; date?: string };

export default async function ChooseTimePage({ searchParams }: { searchParams: Promise<Search> }) {
  const sp = await searchParams;
  const serviceId = Number(sp.service);
  const doctorId = Number(sp.doctor);

  const [service, doctor] = await Promise.all([getService(serviceId), getDoctor(doctorId)]);
  if (!service || !doctor) redirect('/book');
  if (!(await doctorOffersService(doctor.id, service.id))) redirect('/book');

  const settings = await getSettings();
  const week = await getWeekRanges(doctor.id);
  const now = localNow();
  const windowDays = Math.min(settings.booking_window_days, 21);
  const days = Array.from({ length: windowDays }, (_, index) => addDaysISO(now.date, index));
  const taken = await getTakenInRange(doctor.id, days[0], days[days.length - 1]);

  const slotsByDay = new Map<string, Slot[]>();
  for (const day of days) {
    const ranges = week[weekdayOfISO(day)] ?? [];
    slotsByDay.set(
      day,
      slotsForDay(ranges, settings.slot_minutes, taken[day] ?? [], minStartFor(day, settings.lead_minutes, now)),
    );
  }

  const requested = isISODate(sp.date) && days.includes(sp.date) ? sp.date : null;
  const selected =
    (requested && slotsByDay.get(requested)?.length ? requested : null) ??
    days.find((day) => (slotsByDay.get(day)?.length ?? 0) > 0) ??
    requested ??
    days[0];

  const slots = slotsByDay.get(selected) ?? [];
  const anyAvailable = days.some((day) => (slotsByDay.get(day)?.length ?? 0) > 0);

  return (
    <div className="shell">
      <TopBar back={`/book/doctor?service=${service.id}`} title="حجز ميعاد" />
      <Steps total={4} current={3} />
      <h2 style={{ fontSize: 21, margin: '4px 0 4px' }}>اختار الميعاد</h2>
      <p className="muted small" style={{ marginTop: 0, marginBottom: 12 }}>
        {doctor.name} · {service.name}
      </p>

      <div className="days">
        {days.map((day) => {
          const count = slotsByDay.get(day)?.length ?? 0;
          const isOn = day === selected;
          const classes = ['day', isOn ? 'on' : '', count === 0 && !isOn ? 'off' : ''].join(' ').trim();
          return (
            <Link
              key={day}
              href={`/book/time?service=${service.id}&doctor=${doctor.id}&date=${day}`}
              className={classes}
              aria-current={isOn ? 'date' : undefined}
            >
              <div className="day-name">{weekdayName(weekdayOfISO(day))}</div>
              <div className="day-num">{day.slice(8)}</div>
            </Link>
          );
        })}
      </div>

      <div className="section-label" style={{ marginTop: 6 }}>{formatDateLong(selected)}</div>

      {!anyAvailable ? (
        <div className="empty">
          مفيش مواعيد فاضية في الفترة الجاية.
          <div className="small" style={{ marginTop: 8 }}>كلم العيادة يحجزولك.</div>
        </div>
      ) : slots.length === 0 ? (
        <div className="empty">
          مفيش مواعيد فاضية في اليوم ده.
          <div className="small" style={{ marginTop: 8 }}>اختار يوم تاني من اللي فوق.</div>
        </div>
      ) : (
        <>
          <div className="slots">
            {slots.map((slot) => (
              <Link
                key={slot.start_min}
                href={`/book/confirm?service=${service.id}&doctor=${doctor.id}&date=${selected}&start=${slot.start_min}`}
                className="slot"
              >
                {slot.time}
              </Link>
            ))}
          </div>
          <p className="muted small" style={{ marginTop: 12 }}>
            {slots.length} ميعاد فاضي · مدة الميعاد {settings.slot_minutes} دقيقة
          </p>
        </>
      )}
    </div>
  );
}
