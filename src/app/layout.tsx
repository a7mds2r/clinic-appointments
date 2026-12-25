import type { Metadata, Viewport } from 'next';
import Script from 'next/script';
import './globals.css';
import PwaRegister from './pwa-register';

export const metadata: Metadata = {
  title: 'حجز مواعيد العيادة',
  description: 'احجز ميعادك في العيادة من موبايلك في أقل من دقيقة.',
  manifest: '/manifest.webmanifest',
  icons: {
    icon: [{ url: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' }],
    apple: [{ url: '/icons/apple-touch-icon.png', sizes: '180x180' }],
  },
  applicationName: 'العيادة',
  appleWebApp: { capable: true, title: 'العيادة', statusBarStyle: 'default' },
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
  return (
    <html lang="ar" dir="rtl">
      <body>
        <Script id="theme-boot" strategy="beforeInteractive">{THEME_BOOT}</Script>
        {children}
        <PwaRegister />
      </body>
    </html>
  );
}
