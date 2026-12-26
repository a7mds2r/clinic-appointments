import Link from 'next/link';
import type { Metadata } from 'next';
import WhatsAppFab from '@/components/whatsapp-fab';
import { redirect } from 'next/navigation';
import ScrollRow from '@/components/scroll-row';
import { Icon, SOLO_STEP_NAMES, Steps, TopBar } from '@/components/chrome';
import {
  getClinicShape,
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

export const metadata: Metadata = {
  title: 'اختار الميعاد',
  description: 'المواعيد الفاضية في العيادة، محدثة من قاعدة البيانات.',
  robots: { index: false, follow: true },
};

export const dynamic = 'force-dynamic';

type Search = { service?: string; doctor?: string; date?: string };

export default async function ChooseTimePage({ searchParams }: { searchParams: Promise<Search> }) {
  const sp = await searchParams;
  const serviceId = Number(sp.service);
  const doctorId = Number(sp.doctor);

  const [service, doctor] = await Promise.all([getService(serviceId), getDoctor(doctorId)]);
  if (!service || !doctor) redirect('/book');
  if (!(await doctorOffersService(doctor.id, service.id))) redirect('/book');

  const shape = await getClinicShape();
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
  const morning = slots.filter((slot) => slot.start_min < 720);
  const evening = slots.filter((slot) => slot.start_min >= 720);
  const anyAvailable = days.some((day) => (slotsByDay.get(day)?.length ?? 0) > 0);

  const slotLink = (slot: Slot) =>
    `/book/confirm?service=${service.id}&doctor=${doctor.id}&date=${selected}&start=${slot.start_min}`;

  return (
    <div className="wrap">
      <TopBar back={shape.solo ? '/book' : `/book/doctor?service=${service.id}`} title="حجز ميعاد" />
      <Steps current={shape.solo ? 2 : 3} labels={shape.solo ? SOLO_STEP_NAMES : undefined} />
      <h1 style={{ fontSize: 24, fontWeight: 700, letterSpacing: '-0.02em' }}>اختار الميعاد</h1>
      <p className="note" style={{ margin: '6px 0 14px' }}>
        {service.name}
        {shape.solo ? '' : ` · ${doctor.name}`}
      </p>

      <ScrollRow className="days" label="أيام الشهر">
        {days.map((day) => {
          const count = slotsByDay.get(day)?.length ?? 0;
          const isOn = day === selected;
          const isToday = day === now.date;
          const classes = ['day', isOn ? 'on' : '', count === 0 && !isOn ? 'off' : ''].join(' ').trim();
          return (
            <Link
              key={day}
              href={`/book/time?service=${service.id}&doctor=${doctor.id}&date=${day}`}
              className={classes}
              aria-current={isOn ? 'date' : undefined}
            >
              <div className="day-name">{weekdayName(weekdayOfISO(day))}</div>
              <div className="day-num">{Number(day.slice(8))}</div>
              <div className="day-today">{isToday ? 'النهاردة' : count > 0 ? `${count}` : '—'}</div>
            </Link>
          );
        })}
      </ScrollRow>

      <div className="label" style={{ marginTop: 22 }}>{formatDateLong(selected)}</div>

      {!anyAvailable ? (
        <div className="empty">
          <div className="empty-icon"><Icon name="calendar" size={28} /></div>
          مفيش مواعيد فاضية في الفترة الجاية.
          <div className="note" style={{ marginTop: 8 }}>كلم العيادة يحجزولك.</div>
        </div>
      ) : slots.length === 0 ? (
        <div className="empty">
          <div className="empty-icon"><Icon name="clock" size={28} /></div>
          مفيش مواعيد فاضية في اليوم ده.
          <div className="note" style={{ marginTop: 8 }}>اختار يوم تاني من الشريط اللي فوق.</div>
        </div>
      ) : (
        <>
          {morning.length > 0 ? (
            <section className="slot-group">
              <h2>صباحًا</h2>
              <div className="slots">
                {morning.map((slot) => (
                  <Link key={slot.start_min} href={slotLink(slot)} className="slot">{slot.time}</Link>
                ))}
              </div>
            </section>
          ) : null}
          {evening.length > 0 ? (
            <section className="slot-group">
              <h2>مساءً</h2>
              <div className="slots">
                {evening.map((slot) => (
                  <Link key={slot.start_min} href={slotLink(slot)} className="slot">{slot.time}</Link>
                ))}
              </div>
            </section>
          ) : null}
          <p className="note" style={{ marginTop: 18 }}>
            {slots.length} ميعاد فاضي · مدة الميعاد {settings.slot_minutes} دقيقة
          </p>
        </>
      )}
      <WhatsAppFab />
    </div>
  );
}
