import Link from 'next/link';
import ThemeToggle from './theme-toggle';

export type IconName =
  | 'back' | 'chev' | 'check' | 'calendar' | 'clock' | 'tooth' | 'child'
  | 'sparkle' | 'stethoscope' | 'phone' | 'whatsapp' | 'user' | 'lock' | 'plus' | 'inbox'
  | 'sun' | 'moon';

const PATHS: Record<IconName, React.ReactNode> = {
  back: <path d="M9 6l6 6-6 6" />,
  chev: <path d="M15 6l-6 6 6 6" />,
  check: <path d="M5 12.5l4.5 4.5L19 7" />,
  calendar: <><rect x="3.5" y="5" width="17" height="15.5" rx="3" /><path d="M8 3v4M16 3v4M3.5 10h17" /></>,
  clock: <><circle cx="12" cy="12" r="8.5" /><path d="M12 7.5V12l3 2" /></>,
  tooth: <path d="M12 3.5c-2 0-2.6 1-4.3 1C6 4.5 4.5 5.8 4.5 8.3c0 2.2.9 3.4 1.4 5.4.4 1.6.4 3 .9 4.6.3 1 .9 1.7 1.7 1.7 1.2 0 1.2-1.6 1.6-3.3.3-1.3.7-2.2 1.9-2.2s1.6.9 1.9 2.2c.4 1.7.4 3.3 1.6 3.3.8 0 1.4-.7 1.7-1.7.5-1.6.5-3 .9-4.6.5-2 1.4-3.2 1.4-5.4 0-2.5-1.5-3.8-3.2-3.8-1.7 0-2.3-1-4.3-1z" />,
  child: <><circle cx="12" cy="7" r="3.2" /><path d="M6 20c0-3.3 2.7-6 6-6s6 2.7 6 6" /></>,
  sparkle: <><path d="M12 3.5l1.9 5.1 5.1 1.9-5.1 1.9L12 17.5l-1.9-5.1L5 10.5l5.1-1.9z" /><path d="M18.5 16.5l.8 2.2 2.2.8-2.2.8-.8 2.2-.8-2.2-2.2-.8 2.2-.8z" /></>,
  stethoscope: <><path d="M6 4v5a4 4 0 008 0V4" /><path d="M10 13v3a4.5 4.5 0 009 0v-2" /><circle cx="19" cy="12" r="2" /></>,
  phone: <path d="M6.5 3.5h2.2l1.6 4-2 1.3a11 11 0 005.4 5.4l1.3-2 4 1.6v2.2c0 1.4-1.1 2.5-2.5 2.5A14.5 14.5 0 014 6c0-1.4 1.1-2.5 2.5-2.5z" />,
  whatsapp: <><path d="M20 11.7a8 8 0 01-11.9 7L4 20l1.4-4A8 8 0 1120 11.7z" /><path d="M9 9.5c0 3 2.5 5.5 5.5 5.5.6 0 1-.5 1-1l-1.6-.9-1 1a6 6 0 01-2.9-2.9l1-1L10 8.5c-.5 0-1 .4-1 1z" /></>,
  user: <><circle cx="12" cy="8" r="3.6" /><path d="M5 20c0-3.6 3.1-6.5 7-6.5s7 2.9 7 6.5" /></>,
  lock: <><rect x="4.5" y="10" width="15" height="10.5" rx="3" /><path d="M8 10V7.5a4 4 0 018 0V10" /></>,
  plus: <path d="M12 5v14M5 12h14" />,
  inbox: <><path d="M3.5 12.5l2.6-7A2 2 0 018 4h8a2 2 0 011.9 1.5l2.6 7" /><path d="M3.5 12.5h4l1 2.5h7l1-2.5h4v4a2 2 0 01-2 2h-13a2 2 0 01-2-2z" /></>,
  sun: <><circle cx="12" cy="12" r="4.2" /><path d="M12 3v2.2M12 18.8V21M3 12h2.2M18.8 12H21M5.6 5.6l1.6 1.6M16.8 16.8l1.6 1.6M18.4 5.6l-1.6 1.6M7.2 16.8l-1.6 1.6" /></>,
  moon: <path d="M20 14.4A8.2 8.2 0 019.6 4a8.5 8.5 0 106.6 12.7c1.2-.5 2.4-1.3 3.8-2.3z" />,
};

export function Icon({ name, size = 20, className }: { name: IconName; size?: number; className?: string }) {
  return (
    <svg
      className={className}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {PATHS[name]}
    </svg>
  );
}

export function serviceIcon(name: string): IconName {
  if (/أسنان|ضرس|سن/.test(name)) return 'tooth';
  if (/أطفال|طفل/.test(name)) return 'child';
  if (/تنظيف|حشو|تجميل/.test(name)) return 'sparkle';
  return 'stethoscope';
}

export function TopBar({ back, title, action }: { back?: string; title?: string; action?: React.ReactNode }) {
  return (
    <div className="bar">
      {back ? (
        <Link href={back} className="icon-btn" aria-label="رجوع">
          <Icon name="back" size={18} />
        </Link>
      ) : (
        <span className="brand">
          <span className="brand-mark"><Icon name="plus" size={18} /></span>
        </span>
      )}
      <span className="bar-title">{title ?? 'حجز المواعيد'}</span>
      <span className="bar-spacer" />
      {action}
      <ThemeToggle />
    </div>
  );
}

export const STEP_NAMES = ['الخدمة', 'الدكتور', 'الميعاد', 'البيانات'];
/** A solo clinic drops the doctor step and keeps the same look. */
export const SOLO_STEP_NAMES = ['الخدمة', 'الميعاد', 'البيانات'];

export function Steps({ current, labels = STEP_NAMES }: { current: number; labels?: string[] }) {
  const total = labels.length;
  const pct = Math.round(((current - 1) / (total - 1)) * 100);
  return (
    <nav className="steps" aria-label={`خطوة ${current} من ${total}`}>
      <div className="steps-track"><span style={{ width: `${Math.max(pct, 6)}%` }} /></div>
      <div className="steps-label">
        <b>{current}</b> من {total}
        <span aria-hidden="true">·</span>
        {labels[current - 1]}
      </div>
    </nav>
  );
}

export function StatusPill({ status, label }: { status: string; label: string }) {
  return <span className={`pill pill-${status}`}>{label}</span>;
}
