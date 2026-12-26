# QA and production-readiness audit — clinic appointments

**Site:** https://clinicappointments.vercel.app
**Source:** https://github.com/a7mds2r/clinic-appointments (commit `ba1fa8e`)
**Audited:** 27 December 2026
**Method:** source review + a local copy of the app running its production build (`next build` + `next start`) against a local PGlite database seeded from `clinic.config.json`, driven with HTTP flows, headless Chrome (Puppeteer) and Lighthouse.
**Verdict:** **READY WITH MINOR ISSUES**

---

## الملخص بالعربي

اتعمل فحص كامل للموقع من الكود للتجربة الفعلية على نسخة محلية بقاعدة بيانات محلية (مفيش أي لمس لبيانات الإنتاج ولا رسائل تليجرام حقيقية).

- **١٤ مشكلة اتصلحت**، منهم ٥ خطيرة: `npm run seed` كان بيفشل على قاعدة بيانات جديدة، زرار «إرجاع» في شاشة العيادة كان ميت، ومسارات التليجرام والـcron كانت «بتفتح» لو السر مش متظبط، وصلاحية «صاحب العيادة» كانت بتتحدد لأول واحد يبعت للبوت.
- **الأداء:** Lighthouse موبايل — الأداء ١٠٠، الإتاحة ١٠٠ (كانت ٩٣)، أفضل الممارسات ١٠٠، SEO ١٠٠.
- **مفيش مشاكل في المقاسات** من ٣٢٠ لـ١٩٢٠ بكسل، ومفيش أخطاء في الكونسول.
- **قبل ما تشغّله على عيادة حقيقية لازم تعمل ٣ حاجات بنفسك:** تغيّر باسورد الدخول المنشور في الريبو (`clinic1234`)، تحط رقم تليفون العيادة الحقيقي (الحالي `01000000000` وهمي)، وتظبط مزوّد إيميل لو عايز التذكيرات توصل.
- **خاصية «إيقاف حجز يوم» مش موجودة في المشروع أصلاً** — مفيش كود ولا زرار ولا جدول. لو محتاجها فهي شغل جديد، ومحتاجة قرار: تمنع الحجز بس، ولا تنقل الحجوزات الموجودة؟

---

## Executive summary

The application is well built: a single source of truth in Postgres, the double-booking guard enforced by a partial unique index, transactional postpone with a row lock, an audit log written in the same transaction as the change, 108 unit tests against a real database, and a clean mobile-first RTL interface. Booking, cancellation, the clinic screen and the Telegram panel all work end to end on the local copy.

The problems found were not in the booking core. They were at the edges: a first-run seed that crashes, a dead button, three authentication paths that fail *open* when a secret is missing, an owner role that could be claimed by a stranger, and the "last 10%" of web quality (404, SEO metadata, calendar format, landmarks and contrast).

**What was verified end to end** on the local copy: booking with all validation paths, the concurrency race for one slot (four parallel requests, exactly one wins), per-phone and per-IP limits, cancel → slot released → re-book, XSS escaping of name/notes, clinic login and staff actions, reopen, ICS export, Telegram webhook authorization and role rules, and all three cron routes.

**What could not be verified** (and why): real Telegram delivery (no bot token — the code path is exercised with the console transport, and every authorization rule around it was tested), real email delivery (`MAIL_PROVIDER=console`), and anything that would require writing to the production database or sending to a real clinic/patient. Nothing was deployed or pushed; there are no Vercel/GitHub tokens in this environment.

### Before you point this at a real clinic

1. **Change the demo login.** `01000000001 / clinic1234` is in the public README and works on the live site: anyone can open `/clinic` and read every patient's name and phone. Edit `clinic.config.json`, run `npm run seed`, redeploy. (Not changed here — production credentials are yours to change.)
2. **Replace the placeholder clinic data**: phone `01000000000`, staff numbers `0100000000x`, doctor email `sara@example.com`. The WhatsApp button currently opens `wa.me/201000000000`.
3. **Set an email provider** (`RESEND_API_KEY` or `BREVO_API_KEY`, plus `MAIL_FROM`) or reminders are only logged.
4. **"إيقاف حجز يوم" does not exist.** No route, no table, no button; `README.md` lists it under *Known limitations* ("Close a day is not built"). Nothing to test. If you expect it, it is a new feature and needs a product decision first: block new bookings only, or move the existing ones?

---

## Issues found and fixed

| # | Severity | Issue | Fix | Verification |
|---|---|---|---|---|
| 1 | High | `npm run seed` crashed on a fresh database (`column "staff_id" does not exist`): it applied `SCHEMA_SQL_FULL` but its staff step writes `telegram_chats.staff_id` / `pending_role`, created by `STAFF_SQL`. A new deployment that seeds before the first web request fails halfway — clinic, services and doctors written, staff missing, exit code 1. | `scripts/seed.mjs` now applies `SCHEMA_SQL_PANEL`. | `rm -rf .data && node scripts/seed.mjs` completes: 4 services, 1 doctor, 3 staff. |
| 2 | High | The **«إرجاع» (reopen) button was dead.** `runStaffAction` returned `closed` for every action on a cancelled/completed/no-show booking before reaching the reopen branch, and `applyStaffAction` threw the outcome away, so the page said nothing. | `runStaffAction` allows `reopen` from a finished state; a slot taken in the meantime (SQLSTATE `23505`) returns a new `conflict` error; the web action route redirects with `?error=` and the clinic page shows an Arabic message. | Reopen flipped two cancelled bookings back to `booked`; reopening into a re-booked slot returned `error=conflict` and the page explained it. |
| 3 | High | **Telegram webhook failed open**: `if (!secret) return true`. With `TELEGRAM_WEBHOOK_SECRET` unset, anyone could POST fake updates — the handler reads and changes bookings and links chats. | 503 `webhook_secret_not_configured` when unset (with a console error naming the variable), timing-safe comparison otherwise. | No header → 401; wrong secret → 401; correct → 200. A live probe confirmed the deployment already has the secret set, so its behaviour does not change. |
| 4 | High | **Cron routes failed open**: an unauthenticated `GET /api/cron/evening` sends reminder emails and posts to Telegram. `if (!secret) return true` on all three routes. | Shared `src/lib/cron-auth.ts`: 503 when `CRON_SECRET` is unset, timing-safe compare, `Authorization: Bearer` or `?key=`. | 401 without a secret, 200 with the bearer header and with `?key=`, on `/digest`, `/evening`, `/reminders`. |
| 5 | High | **Owner privileges were guessable.** `clinicChatId()` fell back to "the oldest chat that ever messaged the bot", and that value was used for *authorization* (`panelActor`, the webhook owner branch). With `TELEGRAM_CHAT_ID` unset, the first stranger to message the bot became the owner: every booking with name and phone, plus confirm/cancel. | New `ownerChatId()` (explicit `TELEGRAM_CHAT_ID` only) used for authorization; notification *delivery* keeps its old fallback. | An unverified chat pressing `a:confirm:1` → HTTP 403. |
| 6 | Medium | No limit on clinic-login attempts: unlimited password guessing against a short password. | `login_attempts` table (idempotent schema) + 10 failures per 15 minutes per phone or IP, generic error, cleared on success. | 10 failures → `?error=blocked`; the real account still signs in while another phone is capped. |
| 7 | Medium | Default 404 was Next's English page: "This page could not be found", no branding, no way back, and two `<title>` tags. | `src/app/not-found.tsx` in Arabic, in the site's own design system, with two ways back. | Screenshot at 375px and 1280px; HTTP 404 preserved. |
| 8 | Medium | `robots.txt` and `sitemap.xml` both 404 (live too); one shared title on every page; no canonical, no Open Graph, no Twitter card — a shared link showed no preview. | `robots.ts` (clinic, patient, API and form-result routes disallowed), `sitemap.ts`, per-page titles and canonicals, `noindex` on `/clinic*`, `/a/*`, `/book/confirm`, `/book/done`; OG/Twitter with a generated 1200×630 `og.png`. | `robots.txt` 200, `sitemap.xml` 200, per-page titles confirmed, `og:image` 1200×630 confirmed, `/favicon.ico` now 200. |
| 9 | Medium | ICS export broke RFC 5545: `DTSTAMP` carried Cairo wall-clock time with a `Z` (UTC) suffix — two hours in the future; Arabic lines ran past the 75-octet limit with no folding, which strict clients reject; `,` and `;` unescaped; no `METHOD`. | Real UTC `DTSTAMP`, octet-aware line folding, text escaping, `METHOD:PUBLISH`, `X-WR-TIMEZONE`. | Longest line 72 octets; `DTSTAMP` within 0 s of real UTC; file structure printed and checked. |
| 10 | Medium | Accessibility: no `<main>` landmark on any page; `<dt>/<dd>` outside any `<dl>` on the home hours card; `h1` → `h3` jump in the slot picker; body text at 3.8:1 (`--muted`) and 2.3:1 (`--faint`) — below WCAG AA. | `<main>` in the layout; `<dl className="hours">`; `h2` for slot groups; `--muted: #5a6e74`, `--faint: #64777d`, and the two *text* uses of `--faint` moved to `--muted`. | Lighthouse accessibility **93 → 100** on `/`, `/book`, `/book/time`, `/privacy`; `dlitem`, `landmark-one-main`, `heading-order`, `color-contrast` all pass. |
| 11 | Medium | No privacy policy anywhere, although the form collects a name, phone, optional email and free-text notes. | `/privacy` describing exactly what is stored (including the IP kept for rate limiting), who sees it (clinic screen and Telegram bot), the email provider, cookies (only the clinic session cookie; theme in `localStorage`), retention and how to ask for deletion. Linked from the home footer and the booking consent line. | Page renders; content checked line by line against `db/schema.mjs`, `notify.ts`, `limits.ts`. **Needs legal review** — it is an accurate description, not a legal opinion. |
| 12 | Low | No security headers; `X-Powered-By: Next.js`. | `next.config.mjs`: `X-Content-Type-Options`, `Referrer-Policy`, `X-Frame-Options`, `Permissions-Policy`; `poweredByHeader: false`. | Headers present on all routes. |
| 13 | Low | `/favicon.ico` returned 404. | Generated from the app icon (16/32/48). | 200. |
| 14 | Low | `manifest.webmanifest` `theme_color` `#0f766e` did not match the CSS brand `#0f6b62`. | Aligned. | Manifest checked. |

## Checklist by phase

| Phase | Result |
|---|---|
| 1 Discovery | Next.js 16.5.3 (App Router, React 19, TypeScript), Postgres via `pg` / PGlite, plain CSS with self-hosted IBM Plex Sans Arabic (8 woff2, `unicode-range` + `font-display: swap`), Vitest (108 tests), Vercel + 2 cron jobs. 21 routes, 6 shared components, no ORM. |
| 2 Functional | Booking, validation (name/phone/email/date/window/closed day/slot alignment/service-doctor pair), duplicate prevention, rate limits, cancel, re-book after cancel, clinic login, staff actions, reopen, ICS, Telegram webhook rules, all three cron routes. Four parallel requests for one slot → exactly one booking. No dead links; every `href` resolves. |
| 3 Responsive | 42 page × width combinations (320/375/414/768/1024/1440/1920): no horizontal overflow, no elements outside the viewport, exactly one `<main>`, no console errors. The day strip scrolls horizontally on purpose, with the fade affordance. |
| 4 RTL / Arabic | `lang="ar" dir="rtl"` on `<html>`; logical properties used throughout; Arabic-Indic digits, `+20`, `0020` and spaced numbers all normalise; Latin numerals consistent; IBM Plex Sans Arabic shapes correctly with proper fallbacks. |
| 5 Content | No Lorem Ipsum, no fake testimonials, no unfinished sections. Placeholder *business* data remains (see the list above) — flagged, not invented. |
| 6 Performance | Mobile Lighthouse: `/` 100, `/book` 100, `/book/time` 99, `/privacy` 100. LCP 0.3 s, TBT 0 ms, CLS 0.001, total 412 KiB. Fonts self-hosted with `unicode-range`; no oversized images; unused JS ~31 KiB (framework chunk, not actionable here). |
| 7 SEO / social | Titles, descriptions, canonicals, `robots.txt`, `sitemap.xml`, OG + Twitter with a real 1200×630 image. `/book/time` is intentionally `noindex` (session page with query params), which is why its SEO score is 63. |
| 8 Branding | Icons (192/512/maskable/apple-touch), `favicon.ico`, manifest, per-page titles, no framework default titles. WhatsApp FAB: number comes from clinic settings, `wa.me` link built from it, `padding-bottom: 104px` keeps it off the last element, `rel="noreferrer"`. Number **not** changed (placeholder — needs the real one). |
| 9 Errors / legal | Custom Arabic 404 with correct HTTP status and a return-home link. Privacy policy added and linked. No copyright/ownership text exists to check; the clinic name comes from the database. |
| 10 Security / a11y | No secrets in the client bundle (checked the built output); SQL is parameterised everywhere; no `dangerouslySetInnerHTML` except Next's own theme boot script; user text escaped by React (verified with a `<script>`/`onerror` payload); sessions are HMAC-signed with `timingSafeEqual`; HTTPS + HSTS on Vercel. Keyboard: `:focus-visible` outline everywhere, `<summary>`-based cancel menu, labelled inputs, one `h1` per page. |
| 11 Regression | 108/108 unit tests, `tsc --noEmit` clean, `next build` clean, every public route re-tested, responsive and Lighthouse re-run after the fixes. |
| 12 Report | This file. |

## Measured Lighthouse scores (mobile, local production build)

| Page | Performance | Accessibility | Best practices | SEO |
|---|---|---|---|---|
| `/` | 100 | 100 (was 93) | 100 | 100 |
| `/book` | 100 | 100 (was 93) | 100 | 100 |
| `/book/time?service=1&doctor=1` | 99 | 100 (was 91) | 100 | 63 (intentional `noindex`) |
| `/privacy` | 100 | 100 | 100 | 100 |
| `/clinic/login` | 100 | 100 (was 94) | 100 | 63 (intentional `noindex`) |

The 404 page cannot be scored by Lighthouse because it answers with HTTP 404 (Lighthouse reports 0 for a non-200 page). It was checked by screenshot at 375 and 1280 px instead.

## Remaining issues that need your action

1. **Published demo password** (above) — highest priority before real data.
2. **Placeholder clinic data**: phone, address, staff numbers, doctor email. The address `شارع الجمهورية، الدقيرنيس، الدقهلية` also looks like a placeholder.
3. **Email provider**: `MAIL_PROVIDER=console` logs instead of sending; reminders never reach a patient.
4. **"إيقاف حجز يوم"** is not implemented (see above).
5. **`TELEGRAM_CHAT_ID` must be set explicitly** for the owner to keep full panel access. Before this change it could be inferred from the first chat that messaged the bot; now it must be configured. If the live bot's owner loses access after deploying, that is why.
6. **`CRON_SECRET` and `TELEGRAM_WEBHOOK_SECRET` are now mandatory.** If either is missing the route answers 503 with the variable name in the log instead of running open. After setting `TELEGRAM_WEBHOOK_SECRET`, re-register the webhook with the same `secret_token` (the command is in `README.md` step 5). A live probe showed the current deployment already has the webhook secret set.
7. **Multi-doctor privacy**: the web clinic screen shows every doctor's patients to any signed-in staff member, and any staff member can act on any appointment. Correct for one doctor (the current config); with two doctors, a doctor would see the other's patients. The Telegram panel already enforces per-doctor.
8. **No CSP.** Worth adding after checking Next's inline scripts; `X-Frame-Options` and friends are in place.
9. **Booking window off-by-one**: `createAppointment` accepts a date `booking_window_days` away, one day past what the picker shows. Cosmetic; left alone deliberately.
10. **`x-forwarded-for` is trusted** for the per-IP limit. Right on Vercel, wrong behind another proxy.
11. **No tests for the web routes** (the 108 cover the rules, panel, notifications, staff, phone, slots). A Playwright smoke test of the booking flow would be the natural next step.
12. **Legal review** of `/privacy`, and the clinic's real business details, are yours.

## Changed files

```
scripts/seed.mjs                        schema for a fresh database (PANEL, not FULL)
db/schema.mjs                           login_attempts table + index
src/app/layout.tsx                      <main>, metadata (OG/Twitter/icons/metadataBase)
src/app/not-found.tsx                   new: Arabic 404 in the site's design system
src/app/robots.ts                       new: robots.txt
src/app/sitemap.ts                      new: sitemap.xml
src/app/privacy/page.tsx                new: privacy policy
src/app/page.tsx                        <dl> hours, footer + privacy link, muted colour
src/app/book/page.tsx                   title, canonical
src/app/book/doctor/page.tsx            title, noindex
src/app/book/time/page.tsx              title, h2 slot groups
src/app/book/confirm/page.tsx           title, noindex, privacy link, contrast
src/app/book/done/page.tsx              title, noindex
src/app/a/[token]/page.tsx              title, noindex
src/app/clinic/page.tsx                 title, noindex, action-failure message
src/app/clinic/login/page.tsx           title, noindex, blocked-attempt message
src/app/api/clinic/action/route.ts      runStaffAction + error surfaced to the page
src/app/api/clinic/login/route.ts       login rate limit
src/app/api/cron/{digest,evening,reminders}/route.ts   fail closed
src/app/api/telegram/webhook/route.ts   fail closed, timing-safe, explicit owner
src/app/api/ics/route.ts                RFC 5545 folding, UTC DTSTAMP, escaping, METHOD
src/app/globals.css                     contrast tokens, .hours, .site-foot, h2 slot groups
src/app/manifest.ts                     theme colour
src/lib/booking.ts                      reopen from a finished state, conflict mapping
src/lib/cron-auth.ts                    new: shared cron authorization
src/lib/login-guard.ts                  new: login attempt limiter
src/lib/telegram.ts                     ownerChatId()
src/lib/staff.ts                        panelActor uses the explicit owner
next.config.mjs                         security headers, no X-Powered-By
.env.example                            notes on the now-required secrets
public/og.png, public/favicon.ico       generated brand assets
QA_AUDIT_REPORT.md                      this file
```

No production data was created, changed or deleted. No Telegram message was sent. No credentials, policies or remote infrastructure were touched. Nothing was pushed or deployed.
