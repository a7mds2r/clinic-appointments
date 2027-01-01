# Clinic Appointments — a booking system a small clinic can actually run

A production-shaped appointment system for a single-doctor clinic, in Arabic and right-to-left, built mobile-first. Patients book from their phone in under a minute; the clinic runs the day from a web screen or straight from Telegram.

Live demo: https://clinicappointments.vercel.app
Clinic screen: `/clinic` (demo login `01000000001` / `clinic1234`)
Telegram bot: `@HagzakBot`

## Screenshots

Everything below is a screenshot of the live deployment, except the Telegram messages: capturing the real chat needs a phone login, so those three are rendered from the exact text the bot sends.

**The booking flow, recorded on a phone**, pick a service, pick a slot, fill the details, get the reference:

![The booking flow: service, slot, details, confirmation](docs/screenshots/booking-flow.gif)

*About ten seconds on the live site. The reference `BFUG6G` on the last frame was a real booking made while recording; it was deleted from the database afterwards.*

<table>
<tr>
<td width="50%"><img src="docs/screenshots/booking-confirmation.png" alt="Booking confirmation with the reference number" width="100%"></td>
<td width="50%"><img src="docs/screenshots/appointment-page.png" alt="The patient's appointment page with the cancel button" width="100%"></td>
</tr>
<tr>
<td><em>The confirmation page: the reference number the patient quotes on the phone.</em></td>
<td><em>The same booking's own page, where the patient cancels or calls the clinic.</em></td>
</tr>
<tr>
<td><img src="docs/screenshots/clinic-signin.png" alt="Clinic sign-in page" width="100%"></td>
<td><img src="docs/screenshots/clinic-day-light.png" alt="Clinic day view on a desktop" width="100%"></td>
</tr>
<tr>
<td><em>Staff sign in with the phone number and password the clinic gave them, no email, no app.</em></td>
<td><em>The clinic's day view: the day's appointments with confirm, attended, no-show, cancel and WhatsApp.</em></td>
</tr>
<tr>
<td><img src="docs/screenshots/patient-home-light.png" alt="Patient home page in light mode" width="100%"></td>
<td><img src="docs/screenshots/slot-picker-mobile.png" alt="Slot picker on a phone" width="100%"></td>
</tr>
<tr>
<td><em>The patient home page: the clinic's services and hours, one button to start.</em></td>
<td><em>The slot picker: only slots that are genuinely free, grouped by morning and evening.</em></td>
</tr>
<tr>
<td><img src="docs/screenshots/patient-home-dark.png" alt="Patient home in dark mode" width="100%"></td>
<td><img src="docs/screenshots/clinic-day-dark.png" alt="Clinic day view in dark mode" width="100%"></td>
</tr>
<tr>
<td><em>Dark mode, chosen with the toggle and remembered between visits.</em></td>
<td><em>The clinic's day view in dark mode.</em></td>
</tr>
</table>

**What the clinic sees in Telegram**, rendered from the exact text the bot sends:

<table>
<tr>
<td width="50%"><img src="docs/screenshots/telegram-alert.png" alt="New booking alert in Telegram" width="100%"></td>
<td width="50%"><img src="docs/screenshots/telegram-welcome.png" alt="The bot's welcome message to a doctor" width="100%"></td>
</tr>
<tr>
<td><em>A new booking as it lands: patient, service, doctor, phone, reference, and the action buttons.</em></td>
<td><em>What a doctor gets when he connects his phone: what the bot will send him.</em></td>
</tr>
<tr>
<td><img src="docs/screenshots/telegram-digest.png" alt="The morning digest in Telegram" width="100%"></td>
<td><img src="docs/screenshots/telegram-day-summary.png" alt="The end-of-day summary in Telegram" width="100%"></td>
</tr>
<tr>
<td><em>The 8 AM digest: today's schedule, with confirm, postpone and cancel on every line.</em></td>
<td><em>The evening summary: how the day actually went.</em></td>
</tr>
</table>

---

## The problem it solves

A one-doctor clinic takes bookings on WhatsApp and a paper notebook. Three things go wrong every week:

1. **Double bookings.** Two patients are told 6:00 PM because the notebook and the WhatsApp chat disagree.
2. **No-shows.** Nobody reminds the patient, and nobody knows how the day actually went.
3. **The doctor is glued to the phone.** Every confirm, cancel and reschedule is a manual reply.

This project replaces the notebook with a single source of truth, and puts the controls where the doctor already is: a Telegram message with buttons under it.

## What it does

**Patients** pick a service, see only the slots that are genuinely free, enter a name and phone number, and get a booking reference plus a link they can use later to cancel. No account, no app install.

**The clinic** sees the day, confirms, marks attended or no-show, cancels, and messages the patient on WhatsApp with one tap.

**The doctor** gets a Telegram alert for every new booking with four inline buttons — confirm, postpone, cancel, WhatsApp — and the message rewrites itself in place to show the new state, who did it and when. Each morning a digest of the day arrives; each evening a summary of how it went.

## Stack

| Layer | Choice | Why |
|---|---|---|
| Framework | Next.js 16 (App Router, React 19, TypeScript) | Server components let the booking pages read the database directly, with no client data layer |
| Database | PostgreSQL — Neon in production, PGlite locally | Real Postgres semantics (partial unique indexes, transactions) in both places |
| Data access | `pg` with hand-written SQL | No ORM: the queries that matter here are the constraints and the transactions |
| Styling | Plain CSS with custom properties, self-hosted IBM Plex Sans Arabic | RTL by default, light and dark palettes from the same tokens, no build step for styles |
| Auth | Signed session cookie (HMAC) over the `staff` table | The clinic screen needs a login, nothing more |
| Tests | Vitest against a real PGlite database | The booking rules are database rules; testing them against a mock would prove nothing |
| Hosting | Vercel (Hobby) + Neon | Free tiers, two cron jobs per day |

## Data model

```
clinic_settings     one row: clinic name, phone, address, slot_minutes,
                    booking_window_days, lead_minutes
doctors             id, name, specialty, email, active, sort_order
services            id, name, note, active, sort_order
doctor_services     which doctor offers which service        (doctor_id, service_id)
doctor_schedule     weekly hours: doctor_id, weekday, start_min, end_min
appointments        id, token, doctor_id, service_id, appt_date, start_min, end_min,
                    patient_name, patient_phone, patient_email, notes, status,
                    cancel_reason, reminder_sent_at, confirmation_sent_at
staff               id, name, phone, password_hash, role ('doctor' | 'staff'),
                    doctor_id, telegram_chat_id, active
telegram_chats      chat_id, staff_id, verified_at, pending_role, name
appointment_events  audit log: appointment_id, booking_ref, action, from/to status,
                    from/to date and start, reason, actor kind/chat/name, created_at
booking_attempts    ip, phone, created_at — the rate-limit ledger
```

The schema lives in `db/schema.mjs` and is applied idempotently on every connection, so a fresh database needs nothing but a connection string.

Two details worth knowing:

- **`appointments.token`** is the patient's private key to their own booking (`/a/<token>`). It is random, not sequential. The booking reference the clinic sees is a short hash of the token (`bookingRef()` in `src/lib/ref.ts`), so a reference that gets read out loud or forwarded says nothing about the token itself.
- **`appointment_events`** is written inside the same transaction as the change it describes. A change that is not logged does not commit.

## How booking works

1. The patient picks a service. In a solo clinic the doctor step is skipped; if a second doctor joins the clinic the same flow grows a doctor step automatically (`getClinicShape()` decides from the number of active doctors).
2. Free slots are computed from the doctor's weekly schedule, the slot length, the lead time (`lead_minutes`) and the appointments already taken that day.
3. Submitting posts to `/api/book`, which re-validates everything server-side — the slot list the patient saw is only a hint.
4. On success the appointment is inserted, an audit row is written, and the clinic is notified on Telegram.

### The double-booking guard

The last line of defence is the database, not the UI:

```sql
create unique index appointments_slot_uidx
  on appointments (doctor_id, appt_date, start_min)
  where status <> 'cancelled';
```

Two requests for the same slot race, one wins, the loser gets SQLSTATE `23505`, which the API turns into *"الميعاد ده اتحجز حالًا. اختار ميعاد تاني."* Cancelling an appointment takes it out of the index, so the slot becomes bookable again immediately.

Postponing from Telegram is a second, harder case: the old slot must be released and the new one taken atomically. `moveAppointment()` runs inside one transaction, locks the appointment row with `select … for update`, checks the target slot, updates, and writes the audit row — so a second person cannot slip into the slot in between.

### Rate limits and caps

| Limit | Default | Where |
|---|---|---|
| Open bookings per phone | 3 | `src/lib/limits.ts` |
| Booking attempts per IP per hour | 6 | `booking_attempts` table |
| Booking window | 14 days | `clinic_settings.booking_window_days` |
| Minimum lead time | 60 minutes | `clinic_settings.lead_minutes` |

Limits are counted in the database, so they survive serverless cold starts.

## The Telegram bot

The bot is the clinic's control panel, not a patient channel. Patients never talk to it; they book on the site and the clinic reaches them on WhatsApp.

### Who gets in

1. A stranger sends `/start` and is asked: **doctor or secretary?**
2. They pick a role, then Telegram's *share my contact* button sends their own phone number.
3. The number is matched against the `staff` table. A number that is not on the list gets a polite refusal and no access — the role they tapped on screen is ignored; the role that counts comes from the staff row.
4. A match links that chat to the staff member and sends a welcome tailored to the role.

The clinic owner's own chat id (`TELEGRAM_CHAT_ID`) always has full access, so an existing setup never breaks. Up to **five** people can be on the bot; the list lives in `clinic.config.json` and is applied by `npm run seed`. Removing someone from the list deactivates them and clears their chat link on the next seed.

### What each role sees

- **Doctor:** his own bookings only, his own morning digest, his own end-of-day summary. Any button press on another doctor's appointment is refused server-side.
- **Secretary:** the whole clinic's day, every booking alert, the full digest.
- **Owner:** everything.

### The buttons

Every booking alert carries `✅ تأكيد`, `⏭ تأجيل`, `✖️ إلغاء` and `💬 واتساب للمريض`. Callback data is `a:<action>:<id>` — an id and nothing else, so a stranger who intercepts a callback learns nothing about the patient.

Pressing a button:

1. Checks the chat is verified staff, and — for a doctor — that the appointment is his.
2. Reads the current state from the database before writing anything.
3. Writes the change and the audit row in one transaction.
4. **Only after the write succeeds** edits the message in place: new status colour, who did it, at what time, and the button set for the new state (no confirm button on an appointment that is already confirmed).
5. Answers the callback with a one-line confirmation.

Postpone does not invent slots: it lists the real free slots from the database as buttons, and the move itself is transactional.

### When things fail

- The write fails or times out → the message is **not** changed, the patient is not messaged, and the doctor gets an alert: *"⚠️ التعديل متسجلش في الموقع، جرّب تاني."*
- The booking was already changed on the website → the doctor is told the current state and the message re-syncs to match the site, with no write.
- The callback comes from a chat that is not verified staff → HTTP 403, no write.
- The webhook is called without the secret header → HTTP 401.

### Message shape

```
🟢 حجز جديد — الاثنين 28 ديسمبر · 5:00 م
أحمد السيد · كشف
د. سارة عبد الرحمن
📱 01098765432 · رقم 447FWE
📝 عنده حساسية من البنسلين
```

The phone and the reference are wrapped in `<code>` so they copy with one tap; the note only appears when the patient wrote one; the status prefix changes colour with the state (`🟢` new, `✅` confirmed, `🟡` postponed, `🔴` cancelled, `📋` digest).

## Reminders and digests

Two Vercel cron jobs, both protected by `CRON_SECRET`:

| Route | Schedule (UTC) | Does |
|---|---|---|
| `/api/cron/digest` | `0 6 * * *` | Emails each doctor their day; posts the clinic digest to Telegram with per-row buttons |
| `/api/cron/evening` | `0 18 * * *` | Sends tomorrow's patient reminders, then posts the day's summary (attended / no-show / cancelled / pending) |

Both accept `?date=YYYY-MM-DD` and a `Bearer` token for manual runs.

## Environment variables

| Name | Required | What it is |
|---|---|---|
| `DATABASE_URL` | production | Neon Postgres connection string, the pooled one. Omit locally to use PGlite |
| `PGLITE_DIR` | no | Where local PGlite data lives (default `.data/pgdata`) |
| `SESSION_SECRET` | yes | HMAC key for the clinic login cookie |
| `CRON_SECRET` | yes | Bearer token the cron routes require |
| `PUBLIC_BASE_URL` | yes | Public origin, used in patient links and messages |
| `CLINIC_TZ` | no | Clinic timezone, default `Africa/Cairo` |
| `MAIL_PROVIDER` | no | `console` (logs), `resend` or `brevo`; auto-detected from the API key when unset |
| `MAIL_FROM` | with mail | From address for reminder emails |
| `RESEND_API_KEY` / `BREVO_API_KEY` | with mail | API key for the chosen provider |
| `TELEGRAM_BOT_TOKEN` | for the bot | Bot token from @BotFather |
| `TELEGRAM_CHAT_ID` | for the bot | The clinic owner's chat id — the top-level allowlist |
| `TELEGRAM_WEBHOOK_SECRET` | yes with a webhook | Secret sent by Telegram on every webhook call |
| `CLINIC_CONFIG` | no | Path to the clinic config file (default `clinic.config.json`) |

Nothing secret belongs in the repository. `.env.local` for development, the platform's environment settings in production.

## Running it locally

```bash
npm install
cp .env.example .env.local        # then fill in the values
npm run dev                       # http://localhost:3000, PGlite, no database server needed
npm run seed                      # loads clinic.config.json
npm test                          # 117 tests against a real PGlite database
```

The first `npm run dev` creates `.data/pgdata` and applies the schema. `npm run seed -- --reset` wipes bookings and starts clean.

To point local development at a real Postgres instead, set `DATABASE_URL` and run `npm run seed`.

## Configuring the clinic

Everything a clinic would want to change lives in `clinic.config.json`: name, phone, address, slot length, booking window, services, doctors with their weekly hours and services, and the staff list.

```json
{
  "staff": [
    { "name": "سكرتارية العيادة", "phone": "01000000001", "password": "clinic1234", "role": "staff" },
    { "name": "د. سارة عبد الرحمن", "phone": "01000000002", "password": "sara12345", "role": "doctor", "doctor": "د. سارة عبد الرحمن" }
  ]
}
```

`npm run seed` is idempotent: it updates what exists, adds what is new, and deactivates doctors and staff that were removed from the file. The staff list is capped at five, and the seed refuses to run with a duplicate phone, a bad number, a missing password or a doctor that is not in the doctors list.

## Deploying

1. Create a project on [neon.tech](https://neon.tech) (free tier is enough) and open **Connect**. Copy the **pooled** connection string: the host contains `-pooler`, and the string looks like `postgresql://…@ep-…-pooler.…neon.tech/neondb?sslmode=require`. The pooled endpoint matters on Vercel, where every serverless instance opens its own connections.
2. Import the repository into Vercel, framework preset **Next.js**.
3. Set the environment variables above for the Production environment. `DATABASE_URL` takes that Neon string; set it for Preview too if you want preview deployments to work.
4. Deploy. The schema needs no separate step: `src/lib/db.ts` applies `db/schema.mjs` on every cold start, so a new, empty Neon database is created the first time a page is opened.
5. Load the clinic data once, from your machine:
   ```bash
   DATABASE_URL='postgresql://…' npm run seed
   ```
5. Register the Telegram webhook:
   ```bash
   curl "https://api.telegram.org/bot$TELEGRAM_BOT_TOKEN/setWebhook" \
     -d "url=$PUBLIC_BASE_URL/api/telegram/webhook" \
     -d "secret_token=$TELEGRAM_WEBHOOK_SECRET"
   ```
6. The two crons are declared in `vercel.json` and start running on the next deployment.
7. `.github/workflows/keep-warm.yml` pings the booking page every four minutes through the clinic's opening hours. Neon's free plan suspends the database after five minutes idle, and the first request after that is slow (2.7s measured against 0.2s warm); the workflow keeps it awake for about 38 CU-hours a month out of the 100 the free plan allows.

A Vercel Hobby account allows two cron jobs, which is why the evening work (reminders plus summary) is one endpoint instead of two.

## Project layout

```
db/schema.mjs              the whole schema, applied idempotently
db/password.mjs            password hashing for the clinic login
scripts/seed.mjs           clinic.config.json → database
src/app/book/…             the patient flow: service → time → details → done
src/app/a/[token]/         the patient's own booking page (cancel)
src/app/clinic/            the clinic screen and login
src/app/api/book/          booking endpoint: validation, limits, insert
src/app/api/clinic/action/ staff actions from the web screen
src/app/api/cron/…         morning digest, evening reminders + summary
src/app/api/telegram/…     the bot webhook
src/lib/booking.ts         booking, staff actions, postpone, all the rules
src/lib/panel.ts           how a booking looks and which buttons it carries
src/lib/staff.ts           who is allowed in, and what they may touch
src/lib/onboarding.ts      the role question, the phone step, the welcomes
src/lib/audit.ts           the appointment_events log
src/lib/notify.ts          booking alerts, digests, reminders
src/lib/telegram.ts        the Telegram transport
src/lib/limits.ts          per-phone and per-IP caps
tests/                     117 tests, all against a real database
docs/screenshots/          the images used in this README
```

## Testing

```bash
npm test
```

The tests run against PGlite, a real Postgres in-process, so the constraints that matter are exercised for real: the unique slot index, the transactional postpone, the audit rows, the role rules, the rate limits and the message rendering.

## Known limitations

- **Email is not actually delivered in the demo.** `MAIL_PROVIDER=console` logs instead of sending until a provider key is configured. Everything else in the reminder path is wired.
- **Patients do not have a Telegram chat.** They book on the site and the clinic reaches them on WhatsApp with a pre-written message; there is no patient-facing bot.
- **One clinic per deployment.** The schema has no tenant column; a second clinic means a second deployment.
- **No payments.** The system books time, it does not take money.
- **WhatsApp is a link, not an API.** `wa.me` opens the clinic's own WhatsApp with the message ready; nothing is sent automatically.
- **"Close a day" is not built.** Blocking a whole day of bookings still needs a decision on what it should mean (block new bookings only, or move existing ones).
- **Rate limits are in Postgres.** Fine for a single clinic; a distributed deployment would want Redis.
- **Hobby cron limit.** Two runs a day, so reminders and the day summary share one endpoint.
- **The demo clinic data is invented** — name, address, phone numbers and doctor emails are placeholders to be replaced through `clinic.config.json`.
- **No file uploads or attachments** anywhere in the flow.

## License

Private project. Not licensed for redistribution.
