'use client';

import { useEffect, useState } from 'react';
import { Icon } from './chrome';

export type Theme = 'light' | 'dark';
export const THEME_KEY = 'clinic-theme';

/** The theme in effect right now: the saved choice, else the system's. */
function readTheme(): Theme {
  const attribute = document.documentElement.dataset.theme;
  if (attribute === 'dark' || attribute === 'light') return attribute;
  return typeof window !== 'undefined' && window.matchMedia('(prefers-color-scheme: dark)').matches
    ? 'dark'
    : 'light';
}

export default function ThemeToggle({ compact = true }: { compact?: boolean }) {
  // null until mounted, so the server and the first client render agree.
  const [theme, setTheme] = useState<Theme | null>(null);

  useEffect(() => {
    setTheme(readTheme());
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const follow = () => {
      if (localStorage.getItem(THEME_KEY)) return;
      setTheme(media.matches ? 'dark' : 'light');
    };
    media.addEventListener('change', follow);
    return () => media.removeEventListener('change', follow);
  }, []);

  const toggle = () => {
    const next: Theme = (theme ?? readTheme()) === 'dark' ? 'light' : 'dark';
    document.documentElement.dataset.theme = next;
    try {
      localStorage.setItem(THEME_KEY, next);
    } catch {
      /* private mode: the theme still applies for this visit */
    }
    setTheme(next);
  };

  const isDark = theme === 'dark';
  const label = isDark ? 'الوضع الفاتح' : 'الوضع الليلي';

  if (!compact) {
    return (
      <button type="button" className="btn btn-sm btn-ghost theme-toggle" onClick={toggle} aria-pressed={isDark}>
        <Icon name={isDark ? 'sun' : 'moon'} size={16} />
        {label}
      </button>
    );
  }

  return (
    <button
      type="button"
      className="icon-btn theme-toggle"
      onClick={toggle}
      aria-label={label}
      title={label}
      aria-pressed={isDark}
    >
      <Icon name={isDark ? 'sun' : 'moon'} size={18} />
    </button>
  );
}
