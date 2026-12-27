import type { Metadata, Viewport } from 'next';
import Script from 'next/script';
import { preload } from 'react-dom';
import './globals.css';
import PwaRegister from './pwa-register';

const SITE_NAME = 'حجز مواعيد العيادة';
const SITE_DESCRIPTION = 'احجز ميعادك في العيادة من موبايلك في أقل من دقيقة.';

export const metadata: Metadata = {
  metadataBase: new URL(process.env.PUBLIC_BASE_URL || 'http://localhost:3000'),
  title: { default: SITE_NAME, template: `%s · ${SITE_NAME}` },
  description: SITE_DESCRIPTION,
  manifest: '/manifest.webmanifest',
  icons: {
    icon: [
      { url: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
      { url: '/favicon.ico', sizes: 'any' },
    ],
    apple: [{ url: '/icons/apple-touch-icon.png', sizes: '180x180' }],
  },
  applicationName: 'العيادة',
  appleWebApp: { capable: true, title: 'العيادة', statusBarStyle: 'default' },
  openGraph: {
    type: 'website',
    locale: 'ar_EG',
    siteName: SITE_NAME,
    title: SITE_NAME,
    description: SITE_DESCRIPTION,
    images: [{ url: '/og.png', width: 1200, height: 630, alt: SITE_NAME }],
  },
  twitter: {
    card: 'summary_large_image',
    title: SITE_NAME,
    description: SITE_DESCRIPTION,
    images: ['/og.png'],
  },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#0f6b62' },
    { media: '(prefers-color-scheme: dark)', color: '#0b1614' },
  ],
};

/** Applies the saved (or system) theme before the first paint, so nothing flashes. */
const THEME_BOOT = `(function(){try{var s=localStorage.getItem('clinic-theme');var dark=s?s==='dark':window.matchMedia('(prefers-color-scheme: dark)').matches;document.documentElement.dataset.theme=dark?'dark':'light';}catch(e){}})();`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  // The two faces the first screen paints with: body text and the headline.
  // Starting their download with the HTML saves a round trip after the CSS.
  preload('/fonts/plex-400-arabic.woff2', { as: 'font', type: 'font/woff2', crossOrigin: 'anonymous' });
  preload('/fonts/plex-700-arabic.woff2', { as: 'font', type: 'font/woff2', crossOrigin: 'anonymous' });

  return (
    <html lang="ar" dir="rtl">
      <body>
        <Script id="theme-boot" strategy="beforeInteractive">{THEME_BOOT}</Script>
        <main>{children}</main>
        <PwaRegister />
      </body>
    </html>
  );
}
