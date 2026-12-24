import Link from 'next/link';

export function TopBar({ back, title }: { back?: string; title?: string }) {
  return (
    <div className="topbar">
      {back ? (
        <Link href={back} className="topbar-back" aria-label="رجوع">
          ›
        </Link>
      ) : null}
      <div className="brand">
        <span className="brand-mark" aria-hidden="true">+</span>
        <span>{title ?? 'حجز المواعيد'}</span>
      </div>
    </div>
  );
}

export function Steps({ total, current }: { total: number; current: number }) {
  return (
    <div className="steps" aria-hidden="true">
      {Array.from({ length: total }, (_, index) => (
        <span key={index} className={index < current ? 'on' : ''} />
      ))}
    </div>
  );
}
