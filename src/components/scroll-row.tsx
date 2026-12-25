'use client';

import { useEffect, useRef, useState } from 'react';

/**
 * A horizontal strip that shows a soft fade on the side it can still scroll to,
 * so the cut-off day chip reads as "more days this way" instead of a broken layout.
 */
export default function ScrollRow({
  children,
  className = '',
  label,
}: {
  children: React.ReactNode;
  className?: string;
  label?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [edges, setEdges] = useState({ more: false, before: false });

  useEffect(() => {
    const element = ref.current;
    if (!element) return;

    const measure = () => {
      const max = element.scrollWidth - element.clientWidth;
      const offset = Math.abs(element.scrollLeft);
      setEdges({ more: max > 4 && offset < max - 4, before: max > 4 && offset > 4 });
    };

    measure();
    element.addEventListener('scroll', measure, { passive: true });
    window.addEventListener('resize', measure);
    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measure) : null;
    observer?.observe(element);

    return () => {
      element.removeEventListener('scroll', measure);
      window.removeEventListener('resize', measure);
      observer?.disconnect();
    };
  }, []);

  const classes = ['scroll-row', edges.before ? 'has-before' : '', edges.more ? 'has-more' : '', className]
    .filter(Boolean)
    .join(' ');

  return (
    <div ref={ref} className={classes} role="group" aria-label={label}>
      {children}
    </div>
  );
}
