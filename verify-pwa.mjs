import puppeteer from 'puppeteer-core';
const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: ['--no-sandbox'] });
const page = await browser.newPage();
await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
await page.goto('http://localhost:3000/', { waitUntil: 'networkidle0' });
const sw = await page.evaluate(async () => {
  if (!('serviceWorker' in navigator)) return { supported: false };
  try {
    const reg = await Promise.race([
      navigator.serviceWorker.ready,
      new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), 8000)),
    ]);
    return { supported: true, scope: reg.scope, active: !!reg.active, state: reg.active?.state, controller: !!navigator.serviceWorker.controller };
  } catch (e) { return { supported: true, error: String(e) }; }
});
const manifest = await page.evaluate(async () => {
  const link = document.querySelector('link[rel="manifest"]');
  const res = await fetch(link.href);
  return { href: link.getAttribute('href'), ok: res.ok, body: await res.json() };
});
const icons = [];
for (const icon of manifest.body.icons) {
  const r = await page.evaluate(async (src) => {
    const res = await fetch(src);
    return { src, status: res.status, type: res.headers.get('content-type') };
  }, icon.src);
  icons.push(r);
}
const cacheKeys = await page.evaluate(async () => (await caches.keys()));
const cacheCount = await page.evaluate(async () => {
  const keys = await caches.keys();
  if (!keys.length) return 0;
  const c = await caches.open(keys[0]);
  return (await c.keys()).length;
});
const themeColor = await page.evaluate(() => document.querySelector('meta[name="theme-color"]')?.content);
const displayMode = await page.evaluate(() => getComputedStyle(document.documentElement).direction);
console.log(JSON.stringify({ sw, manifest: { href: manifest.href, ok: manifest.ok, display: manifest.body.display, name: manifest.body.name, short_name: manifest.body.short_name, start_url: manifest.body.start_url, dir: manifest.body.dir }, icons, cacheKeys, cacheCount, themeColor, dir: displayMode }, null, 1));
await browser.close();
