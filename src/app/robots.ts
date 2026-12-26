import type { MetadataRoute } from 'next';

/** Public booking pages only. The clinic screen and patient pages stay out. */
export default function robots(): MetadataRoute.Robots {
  const base = (process.env.PUBLIC_BASE_URL || 'http://localhost:3000').replace(/\/$/, '');
  return {
    rules: [
      {
        userAgent: '*',
        allow: '/',
        disallow: ['/clinic', '/a/', '/api/', '/book/confirm', '/book/done'],
      },
    ],
    sitemap: `${base}/sitemap.xml`,
    host: base,
  };
}
