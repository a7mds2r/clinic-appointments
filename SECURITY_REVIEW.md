# Security review — clinic appointments

**Site:** https://clinicappointments.vercel.app
**Source:** https://github.com/a7mds2r/clinic-appointments
**Reviewed:** 27 December 2026
**Scope:** the 27 items below, each answered for this site specifically, with a test for every protection I claim.
**Overall:** no critical issue left in the code. One critical *operational* finding (published demo credentials, item 25) needs him.

How each item was tested: the production build running locally against a local PGlite database, driven over HTTP (login, forged and expired cookies, cross-site POSTs, SQL-ish input, injection payloads) plus static review of the source, the built client bundle, the git history and the live deployment's headers and paths. Production data, credentials and infrastructure were not touched; no secret appears in this report.

| # | Item | Applies | State |
|---|---|---|---|
| 1 | Authentication | Yes | Fixed (2 gaps) |
| 2 | No secrets in client code | Yes | Verified |
| 3 | Secure database access | Yes | One recommendation |
| 4 | HTTPS enforced | Yes | Verified |
| 5 | Password hashing | Yes | Verified |
| 6 | Server-side validation | Yes | Verified |
| 7 | XSS protection | Yes | Verified |
| 8 | Logging and monitoring | Yes | Fixed (redaction), gaps noted |
| 9 | Admin routes locked down | Yes | Fixed (1 gap) |
| 10 | Parameterised queries | Yes | Verified |
| 11 | Environment variables | Yes | Fixed (1 critical) |
| 12 | Rate limiting | Yes | Verified |
| 13 | CORS restricted | Yes | Verified |
| 14 | Security headers | Yes | Fixed |
| 15 | Secure cookies | Yes | Verified, 1 note |
| 16 | CSRF protection | Yes | Fixed |
| 17 | Expiring password reset links | No (no reset flow) | Not applicable |
| 18 | File upload restrictions | No (no uploads) | Not applicable |
| 19 | Prices and payments | No (no payments) | Not applicable |
| 20 | Debug mode off in production | Yes | Verified |
| 21 | Vulnerable dependencies | Yes | Verified (0) |
| 22 | Unused packages | Yes | Verified (none) |
| 23 | Exposed files | Yes | Verified |
| 24 | Git history scanned | Yes | 1 finding (item 25) |
| 25 | Exposed keys revoked | Yes | Action list for him |
| 26 | Full review | — | Summary at the end |
| 27 | Every protection tested | — | Tests listed per item |

---

## 1. Authentication — fixed

**Applies.** Clinic staff sign in with phone + password at `/clinic/login`; the session is an HMAC-signed cookie. The Telegram bot is a second front door (staff phone matched against the `staff` table).

**Issues found.**
- (High) `/api/clinic/action` trusted the cookie's signature only. It never checked that the staff row still exists and is active, so a removed or deactivated staff member kept write access for up to 12 hours. **Proof:** a cookie I signed for staff id `999` (no such row) returned `303 → /clinic` and the action was accepted, while `/clinic` itself correctly redirected to the login.
- (Medium) No limit on failed attempts (fixed earlier in this engagement, re-tested here).

**Fixed.** The action route now resolves the staff member through `currentStaff()` (row must exist and be `active`), and records their name in the audit log. Login failures are capped at 10 per 15 minutes per phone or IP.

**Tested:** wrong password → generic error; 10 failures → `?error=blocked`; correct password still works while another phone is capped; ghost staff id → `303 /clinic/login`; real staff → action applied; expired cookie → rejected; cookie signed with another key → rejected; cookie for a non-existent staff id on `/clinic` → 307 to login.

## 2. No API keys or secrets in client code — verified

**Applies.** No `NEXT_PUBLIC_*` variable exists anywhere. Grepping the built client bundle (`.next/static`) for `SESSION_SECRET`, `CRON_SECRET`, `TELEGRAM_BOT_TOKEN`, `DATABASE_URL` and this review's own secret values returns nothing. The only inline script is the theme boot (reads `localStorage`). Every secret is read server-side in a route handler or a `serverExternalPackages` module.

## 3. Secure database access — recommendation

**Applies.** `pg` with a pool, hand-written SQL, PGlite locally.

**Finding (Low).** The remote connection is created with `ssl: { rejectUnauthorized: false }` (`src/lib/db.ts`), which encrypts but does not verify the server certificate, so the connection is open to a man in the middle between Vercel and the database.

**Not changed**: turning verification on can break a working deployment whose provider certificate chain is not in Node's trust store, and that is his infrastructure decision. Recommended: try `ssl: { rejectUnauthorized: true }` against the production connection string from a terminal (`npm run seed` is enough to prove it), and if it fails, pin the provider's CA with `ssl: { ca: fs.readFileSync('supabase-ca.crt') }`. Also keep the app's database role limited to what it needs (it needs `select/insert/update` on the tables, not `superuser` or `create role`).

## 4. HTTPS enforced — verified

**Applies.** Live: `http://` answers `308` to `https://`; `strict-transport-security: max-age=63072000; includeSubDomains; preload`. The session cookie is `Secure` in production (`NODE_ENV === 'production'`). No `http://` links are generated: `PUBLIC_BASE_URL` feeds patient links, `wa.me` and `tel:` are used for contact. One caveat: if `PUBLIC_BASE_URL` is left at its default, reminder emails would contain `http://localhost:3000` links — set it in the environment (item 11).

## 5. Password hashing — verified

**Applies.** `db/password.mjs`: `scrypt` with a random 16-byte salt per password, 64-byte output, stored as `scrypt$<salt>$<hash>`, verified with `crypto.timingSafeEqual`. No plaintext password is stored or logged. Weakness is the *value*, not the algorithm: the demo passwords are short and published (item 25). The seed enforces a 6-character minimum, which is low for a clinic screen; 12+ is the better floor.

## 6. Server-side validation — verified

**Applies.** Every booking field is validated on the server, not only in the form: name 3–80 chars after whitespace collapse; phone normalised through `normalizePhone` (accepts `+20`, `0020`, Arabic-Indic digits, spaces; rejects anything that is not an Egyptian number); email regex when present; notes trimmed and cut at 500; date must be a real ISO date, not in the past and inside the booking window; the doctor must be active and must offer that service; the day must have working hours; the slot must be aligned to the grid and inside a range; lead time enforced for today. Staff actions accept only a numeric id and one of five actions; reasons are cut at 200. Cancel accepts only a token.

**Tested:** 12 invalid submissions (bad phone, short name, bad email, past date, Friday closed day, beyond the window, unaligned slot, outside hours, service not offered by that doctor, unknown service, unknown doctor, 81-character name) each produced its own error code; the four phone formats normalised; a 4-way race for one slot produced exactly one booking.

## 7. XSS protection — verified

**Applies.** No `dangerouslySetInnerHTML`, no `innerHTML`, no `eval`, no user-controlled HTML anywhere in `src/`. Patient text is rendered through JSX (escaped). The Telegram side sends `parse_mode: 'HTML'`, which *would* be an injection point, so every patient field goes through `escapeHtml` in `src/lib/panel.ts` (name, service, doctor, phone, notes, cancel reason, actor name).

**Tested:** a booking with the name `<script>alert(1)</script>` and notes `"><img src=x onerror=alert(2)>` rendered as `&lt;script&gt;` and `&quot;&gt;&lt;img src=x onerror=alert(2)&gt;` — text, not markup. A new unit test asserts the Telegram message escapes `<b>` and `<a href>` from the patient name and notes, and that every button carries only an id.

## 8. Logging and monitoring — fixed, gaps remain

**Applies.** Logs go to the Vercel function log; there is no error tracker and no alerting.

**Issues.** (Medium) `[notify] booking=<full patient token>` printed the private key to the patient's own page into the logs, and `[mail:console] to=<full email>` printed the patient's address. Anyone with log access could open a patient's booking page. (Low) Nothing records failed logins or webhook rejections for review.

**Fixed:** the notify log now prints the 6-character booking reference, and the console mail log masks the address (`a***@example.com`). Failed logins are counted in `login_attempts`, which is a queryable record.

**Remaining (his call):** add an error tracker (Sentry free tier) and an uptime check on `/` and `/api/cron/digest`; set a log-based alert on `telegram_ok=false` and on `webhook_secret_not_configured`. Booking events themselves are already in `appointment_events` with actor, action and time.

## 9. Admin routes locked down — fixed

**Applies.** The clinic screen `/clinic` and `/api/clinic/action` are the admin surface; `/api/cron/*` and `/api/telegram/webhook` are machine surface.

**Tested unauthenticated:** `GET /clinic` → 307 to login; `POST /api/clinic/action` without a cookie → 303 to login; with a cookie for a deleted staff id → 303 to login (fixed this round); `GET /api/cron/digest` → 401; webhook without the secret header → 401; `GET /api/clinic/action` → 405 (POST only). The Telegram panel additionally refuses a doctor acting on another doctor's appointment (403) and refuses any unverified chat (403).

**Note (Medium, by design):** the web clinic screen has no roles — every signed-in staff member sees the whole day and can act on any appointment, and a doctor sees the other doctors' patients. Correct for a one-doctor clinic, a privacy problem with two. Fix before adding a second doctor: filter `getDayAppointments` by `staff.doctor_id` when `role = 'doctor'`.

## 10. Parameterised queries — verified

**Applies.** Every query passes values as `$1…$n`; no user input is concatenated into SQL. One template literal exists in SQL (`login-guard.ts`: `now() - ${WINDOW}`) and interpolates a module constant, not input.

**Tested:** a booking with the name `Robert'); DROP TABLE appointments;--` and notes `'; delete from staff; --` was stored and returned verbatim; the home page still rendered and the tables were intact.

## 11. Environment variables checked and complete — one critical fixed

**Required:** `DATABASE_URL` (production), `SESSION_SECRET`, `CRON_SECRET`, `PUBLIC_BASE_URL`, plus `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID`, `TELEGRAM_WEBHOOK_SECRET` for the bot. **Optional:** `MAIL_PROVIDER`/`MAIL_FROM`/`RESEND_API_KEY`/`BREVO_API_KEY`, `CLINIC_TZ`, `CLINIC_CONFIG`, `PGLITE_DIR`.

**Critical issue found:** `src/lib/session.ts` fell back to `'dev-session-secret-change-me'` when `SESSION_SECRET` was unset — a constant published in this repository. On a deployment that forgot the variable, anyone could mint a clinic session and read or change every booking.

**Fixed:** a missing (or placeholder) `SESSION_SECRET` now means no sessions at all. `makeSession` returns null, login redirects to `?error=unconfigured` with a visible message naming the variable, and `readSession` rejects everything.

**Tested:** with `SESSION_SECRET` empty, a cookie signed with the old default → 307 to login; login → `?error=unconfigured` and no `Set-Cookie`; the login page explains it. With a real secret, login works normally. `CRON_SECRET` and `TELEGRAM_WEBHOOK_SECRET` were already made to fail closed earlier in this engagement and were re-tested here.

## 12. Rate limiting — verified

**Applies.** Three limits, all counted in the database so they survive cold starts: 3 open bookings per phone, 6 bookings per IP per hour, 10 login failures per 15 minutes per phone or IP.

**Tested:** the 4th open booking on one number → `error=limit`; the 7th booking from one IP inside an hour → `error=busy` (this actually tripped during my own testing, which is how I know it works); 10 bad logins → `error=blocked`.

**Note (Low):** the per-IP limit trusts the first value of `x-forwarded-for`, which is correct on Vercel and wrong behind another proxy. There is no limit on `/api/ics` or `/a/<token>`, but both need a 72-bit random token, so guessing is not a practical attack (three random tokens → 404).

## 13. CORS restricted — verified

**Applies.** No `Access-Control-Allow-Origin` header is set anywhere, so browsers block cross-origin reads of any endpoint. **Tested:** `GET /` with `Origin: https://evil.example` returns no ACAO header; `OPTIONS /api/book` with a preflight returns 204 with no access-control headers; same on the live deployment.

## 14. Security headers — fixed

**Issue:** only Vercel's HSTS was present. **Fixed** in `next.config.mjs` for every route: `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `X-Frame-Options: SAMEORIGIN`, `Permissions-Policy: camera=(), microphone=(), geolocation=()`, and `poweredByHeader: false` so `X-Powered-By` disappears.

**Tested** on the local production build: all four headers present on `/`; `x-powered-by` gone. **Not yet live** — the live deployment still shows `x-powered-by: Next.js` and none of the new headers, because nothing was deployed from here.

**Note:** no Content-Security-Policy. Adding one needs a pass over Next's inline bootstrap and the theme script (`'unsafe-inline'` or a nonce). Worth doing; I did not add a policy I could not verify against the real page.

## 15. Secure cookies — verified, one note

**Applies.** `clinic_session`: `HttpOnly`, `Secure` in production, `SameSite=Lax`, `Path=/`, `Max-Age=43200` (12 h), no `Domain` attribute, signed with HMAC-SHA256 and compared with `timingSafeEqual`. Logout clears it with `Max-Age=0`.

**Tested:** the actual `Set-Cookie` from the local production build carries `HttpOnly; Secure; SameSite=lax; Max-Age=43200`; an expired cookie and a cookie signed with a different key are both rejected.

**Note (Low):** the name is not `__Host-`-prefixed, which would stop a subdomain from setting a cookie for the parent domain. Renaming it logs every staff member out once; do it at a quiet moment. There is also no session rotation on login (the token is minted fresh per login, which is sufficient here) and no server-side session list, so "sign out everywhere" does not exist.

## 16. CSRF protection — fixed

**Issue:** state-changing POSTs relied on `SameSite=Lax` alone. The server never looked at `Origin`, so a same-site form, an embedded page or any future cookie change would have been enough. **Proof:** `POST /api/clinic/action` with a valid cookie and `Origin: https://evil.example` was accepted (303, action applied).

**Fixed:** `src/lib/http.ts` adds `isCrossSite()`; the staff action, clinic login, logout, booking and cancel routes now return 403 when `Origin` names another host. Requests with no `Origin` (curl, server-to-server, Telegram) are still allowed, since they carry no ambient browser credentials.

**Tested after the fix:** cross-site POST to the staff action → 403; to `/api/book` → 403; to `/api/cancel` → 403; to `/api/clinic/login` → 403; same-origin booking and staff actions still succeed.

## 17. Expiring password reset links — not applicable

**Applies:** no. There is no password reset flow, no "forgot password", no email-based token. Passwords are set in `clinic.config.json` and applied by `npm run seed`, which is a manual admin action, not a link. Nothing to expire, and no reset endpoint to abuse.

**Worth knowing:** the patient's own link `/a/<token>` is intentionally permanent (it is the patient's key to their booking), and the 6-character reference shown to the clinic is the first half of that token. If he ever wants the patient link to expire, that is a product decision, not a bug.

## 18. File upload restrictions — not applicable

**Applies:** no. There is no upload anywhere: no `multipart/form-data` handling, no filesystem writes from a request, no image or document field. The only `fs` use is PGlite creating its local data directory. Avatar or lab-result uploads would need a whole new design (type sniffing, size cap, storage policy).

## 19. Prices and payments — not applicable

**Applies:** no. The system books time; there is no price, cart, deposit or payment provider in the code or the schema. Nothing to verify server-side because nothing is charged.

## 20. Debug mode disabled in production — verified

**Applies.** `next build` + `next start` with `NODE_ENV=production`. **Tested:** no `nextjs-portal` or dev overlay markup in the served HTML; source maps are not served (`/_next/static/chunks/*.map` → 404 locally, 403 on Vercel); `poweredByHeader` off in the new build. There is no `error.tsx`, so Next's production error page is used, which shows a digest and no stack trace. The service worker only registers when `NODE_ENV === 'production'`.

## 21. Vulnerable dependencies — verified

**Applies.** `npm audit` against the installed tree: **0 vulnerabilities** (0 low, 0 moderate, 0 high, 0 critical) — the actual output, not a summary. Five runtime dependencies only (`next`, `react`, `react-dom`, `pg`, `@electric-sql/pglite`), which is a small surface by design. `npm audit` sees published advisories, not unpublished ones; re-run it after every dependency bump.

## 22. Unused packages — verified

**Applies.** All five runtime packages are used: `next` (26 files), `react`, `react-dom` (through Next), `pg` and `@electric-sql/pglite` (dynamic imports in `src/lib/db.ts` and `scripts/seed.mjs`). Dev: `vitest` (9 test files), `typescript`, and the four `@types/*`. Nothing to remove.

## 23. Exposed files — verified

**Tested on the live deployment and locally:** `/.env`, `/.env.local`, `/.git/config`, `/.git/HEAD`, `/package.json`, `/package-lock.json`, `/clinic.config.json`, `/db/schema.mjs`, `/src/lib/session.ts`, `/DEPLOY.md`, `/README.md`, `/vercel.json`, `/tsconfig.json`, `/.data/pgdata/PG_VERSION`, `/backup.sql`, `/backup.zip`, `/node_modules/pg/package.json`, `/_next/static/**/*.map` — every one is 404 (or 403 for the map path) on both. Only `public/` is served, and it holds fonts, icons, `sw.js` and `offline.html`. `.gitignore` covers `node_modules`, `.next`, `.data`, `*.log`, `.env*` and `.vercel`.

## 24. Git history scanned — one finding

**Applies.** Scanned every commit for `.env` files, private keys, cloud keys (`AKIA…`), API keys (`sk-…`), Telegram bot tokens (`bot<digits>:…`), Postgres URLs with a password, and the words secret/token/password in added lines.

**Result:** no `.env` file, no key file, no bot token, no API key and no database URL was ever committed. **What was committed:** the demo clinic logins `01000000001 / clinic1234` and `01000000002 / sara12345`, in `README.md` and `clinic.config.json`, in several commits. That is the finding below.

## 25. Exposed keys revoked — what he must do himself

**Critical (operational): published demo credentials that work on the live site.**

`README.md` publishes `01000000001 / clinic1234` as the demo login and it is live. Anyone who finds the repository can open `/clinic` and read every patient's name, phone, notes and reference, and confirm, cancel or reopen their appointments. The current data is invented, so the present exposure is small — but it becomes a real patient-data breach the moment a real clinic uses this deployment.

Steps for him, in order:
1. Edit `clinic.config.json`: new passwords for all three staff entries (12+ characters, unique). Keep the phone numbers.
2. `DATABASE_URL='postgres://…' npm run seed` against the production database (the seed updates existing staff by phone and rehashes the password).
3. Remove the demo login line from `README.md` (or replace it with "ask the clinic owner"), then redeploy.
4. Sign out of `/clinic` everywhere: existing cookies stay valid for up to 12 hours after a password change, because sessions are signed and stateless. If that matters, rotate `SESSION_SECRET` as well, which invalidates every session at once.
5. If any of those passwords is used anywhere else he cares about, change it there too.

**Nothing else needs revoking.** No API key, bot token, database URL or private key was ever committed, so there is no published secret to rotate. Two things I cannot see from here: whether the Telegram bot token was ever pasted somewhere public (if unsure, BotFather → `/revoke` and re-register the webhook), and whether the Supabase connection string was ever shared outside the Vercel dashboard (if unsure, reset the database password and update `DATABASE_URL`).

## 26. Full review

The security posture is better than the average small Next.js project: signed sessions, scrypt hashing, `timingSafeEqual` comparisons, parameterised SQL everywhere, an audit table written in the same transaction as the change, role rules on the Telegram side, and a small dependency tree with no advisories. The real risk was never the algorithms; it was four "convenience defaults" that turned into open doors when an environment variable was missing — the webhook, the cron routes, the owner chat and the session key. Three were closed earlier in this engagement; the fourth (the session key, which was the most serious of them, because it let anyone forge a clinic session) was closed in this round.

The remaining risk is human: a published password on a live deployment, placeholder business data, and a doctor/secretary model that is fine for one doctor and too open for two.

## 27. Every protection tested — index of the tests run

| Protection | Test | Result |
|---|---|---|
| Login | wrong password, 10 failures, correct password | pass |
| Session signature | cookie signed with another key, expired cookie | rejected |
| Session key missing | forged cookie with the old default, login attempt | rejected, no cookie issued |
| Staff still exists | signed cookie for a deleted staff id against the action API | rejected |
| Admin route | `/clinic` and `/api/clinic/action` with no cookie | redirected to login |
| Machine routes | cron without secret, webhook without/with wrong secret | 401 |
| Machine routes | cron with bearer and `?key=`, webhook with the right secret | 200 |
| CSRF | cross-site POST to action, book, cancel, login | 403 |
| CSRF control | same-origin book and action | succeed |
| CORS | cross-origin read and preflight | no ACAO header |
| SQL injection | `'); DROP TABLE …` in name and notes | stored as text, tables intact |
| XSS (HTML) | `<script>` and `onerror` in name and notes | escaped on the page |
| XSS (Telegram HTML) | `<b>`, `<a href>` in name and notes | escaped (unit test) |
| Double booking | 4 parallel requests for one slot | exactly one wins |
| Rate limits | per phone, per IP, per login | enforced |
| Validation | 12 invalid booking submissions | each rejected with its own code |
| Exposed files | 18 paths, live and local | all 404/403 |
| Secrets in bundle | grep of `.next/static` | none |
| Debug artefacts | dev overlay, source maps, `X-Powered-By` | none / not served / removed in the build |
| Dependencies | `npm audit` | 0 vulnerabilities |
| HTTPS | `http://` request, HSTS header | 308, HSTS preload |

Unit tests: **117 pass** (108 existing + 9 new security tests covering the session key, cross-site detection and Telegram escaping). `tsc --noEmit` clean, `next build` clean.

## Files changed in this round

```
src/lib/session.ts                  no key means no sessions; placeholder refused
src/lib/http.ts                     new: cross-site request detection
src/lib/mail.ts                     masked address in the console transport
src/app/api/clinic/action/route.ts  staff row must exist and be active; origin check; actor name in the audit
src/app/api/clinic/login/route.ts   origin check; refuse to issue a session with no key
src/app/api/clinic/logout/route.ts  origin check
src/app/api/book/route.ts           origin check; booking reference instead of the full token in logs
src/app/api/cancel/route.ts         origin check
src/app/clinic/login/page.tsx       message when SESSION_SECRET is missing
tests/security.test.ts              new: 9 tests
SECURITY_REVIEW.md                  this file
```

Nothing was deployed, pushed, revoked or rotated from here. Production data, database policies, credentials and infrastructure are untouched.
