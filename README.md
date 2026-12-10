# Learn To Pass With Us — Driving School Website

A Next.js (App Router, TypeScript) booking website for Mark's driving
school, **Learn To Pass With Us**. Ready to import into StackBlitz and
deploy on Vercel. No real secrets, keys or personal data are in this repo.

> **Status: working demo / starter.** All pages, booking, messaging,
> progress, licence and account-deletion flows work with demo data
> stored in Vercel Postgres. Stripe Checkout and Google sign-in are
> now wired live (they need real keys in Vercel — see below); live
> Google Calendar (Connecteam rota + booked-lessons calendar) is now
> wired in code too — it needs the three calendar env vars in Vercel
> and the calendar sharing done (see "Google Calendar / Connecteam"
> below), and falls back to the demo rota without them.

## What's included

- **Home page** (`app/page.tsx`) — hero image of the tuition car.
  `public/car.jpg` is a *likeness* of a black 2007 VW Golf GTI, generated
  for the prototype. **Replace it with a real photo of Mark's car** before
  going live (same filename, `public/car.jpg`).
- **Sign-up / login** (`app/signup`, `app/login`) — choose **Pupil** or
  **Instructor**. Instructor sign-up is gated by a passcode that is read
  **only** from the `INSTRUCTOR_PASSCODE` env var
  (`app/api/auth/signup/route.ts`). The code is not in this repo.
  Pupils must give their **full home address** at sign-up, and can add
  an alternative address (e.g. college) for pickup / drop-off.
- **Google sign-in (live)** — Auth.js v5 (`next-auth@beta`, `lib/auth.ts`,
  `app/api/auth/[...nextauth]`). "Continue with Google" on the login and
  sign-up pages signs pupils in with Google; new Google users are created
  as pupils, and instructors still sign up with the passcode. Needs
  `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` / `NEXTAUTH_URL` /
  `NEXTAUTH_SECRET` in Vercel — when they are not set, the buttons show
  a clear "not configured" message and the demo email login keeps working.
  **Biometrics / passkey placeholder** — button on the login
  page; wire WebAuthn (see `lib/auth.ts`).
- **Booking** (`app/book`, `app/api/bookings`) — enter pickup **and**
  drop-off addresses first (both required), pick a length, then times
  appear for that date. Pay by card or cash. Cancel / amend from the
  Dashboard (`app/dashboard`). If no time works, pupils can
  **request another time** (`app/api/time-requests`).
- **Payments** — Stripe Checkout, live (`app/api/stripe/checkout`).
  Card payments go through Stripe Checkout (GBP, price worked out
  server-side from `lib/pricing.ts`); the lesson is created by the
  webhook (`app/api/stripe/webhook`, event `checkout.session.completed`)
  once Stripe confirms payment, and the pupil lands on `/book/success`
  (which checks the session via `app/api/stripe/verify`). Needs
  `STRIPE_SECRET_KEY` (test keys first) and `STRIPE_WEBHOOK_SECRET` in
  Vercel — without a secret key the checkout route returns 503 and the
  booking page tells the pupil to choose cash. Plus a **cash option**
  (lesson is marked "cash due" until paid in person). Prices: 1 hour £40,
  1.5 hours £60, 2 hours £80 — see `lib/pricing.ts`. The instructor can set a
  **different price per pupil** per lesson length at `/pricing`
  (`app/api/pricing`); a custom price always wins for that pupil.
- **Availability** (`app/api/availability`, `lib/availability.ts`) —
  driven by Google Calendar / Connecteam when configured, with a demo
  fallback when it isn't. See "Google Calendar / Connecteam" below.
  Teaching hours are **07:00–18:00** (last lesson finishes by 18:00),
  seven days a week, Sundays included. A lesson must finish **1 hour before** a work shift starts
  and start **1 hour after** one ends. After every lesson there is a
  **flat 30-minute gap** — 30 minutes between lessons for different
  pupils, with no back-to-back bookings for a different pupil.
  The same pupil may book back-to-back (a failsafe if they meant
  to book 2 hours instead of 1, or want a 4-hour block) — the only
  gap for the same pupil is the travel time. Availability also
  depends on **travel time** between lessons
  (max 30 min drive, which must fit inside that 30-minute gap) —
  see `lib/travel.ts`; the demo estimator there must be replaced by a
  routing API (e.g. Google Maps) in production.
- **Schedule view** (`app/schedule`) — booked lessons in date order,
  with Add to Calendar buttons.
- **Add to calendar** — every lesson has a **Download .ics** button
  (Apple / iCloud / Outlook) and an **Add to Google Calendar** link
  (`lib/calendar.ts`, `app/api/calendar/ics`).
- **Messaging** (`app/messages`, `app/api/messages`) — pupil ↔ instructor
  thread, stored in Postgres.
- **Progress** (`app/progress`, `app/api/progress`, `lib/progress.ts`) — the five sections and 34 topics from Mark's screenshots (Basic Skills, Junctions, Manoeuvres, Road Use, Other), 0–4 level scale (Not started → Independent), five-dot sliders, section percentages and rings. Instructors tap a dot to set a level; pupils see it read-only. Levels are stored in Postgres, seeded with the levels from the screenshots.
- **Licence** (`app/licence`) — licence upload section, plus a link to
- **Theory & practical test** (`/licence`, `app/api/pupil`, `lib/theory.ts`) — pupils add their theory pass date; the expiry date (pass date + 2 years) is shown automatically, with an expired warning. The practical test date/time box is only editable once a theory pass date is entered, and takes a time to the minute (e.g. 08:47). The instructor ticks two boxes on the same page to confirm he has physically checked the pupil's licence details and their vision — only an instructor can tick them.
  get a DVLA check code: https://www.gov.uk/view-driving-licence
- **Terms splash** (`components/TermsModal.tsx`, `app/terms`) — new
  pupils must agree to the terms before using the site. The full terms
  text in `app/terms/page.tsx` is placeholder — replace with Mark's
  real terms.
- **Account deletion** (`app/settings`, `app/api/account`) — pupils and
  instructors can delete their own accounts.

## Run it locally

```bash
npm install
cp .env.example .env.local   # fill in the values you have; leave the rest blank
npm run dev                   # http://localhost:3000
npm run build                 # production build check
```

## Import into StackBlitz

1. Zip this folder (or push it to GitHub first).
2. In StackBlitz: **Import from GitHub** (paste the repo URL), or drag
   the zip onto https://stackblitz.com — choose the **Node.js / Next.js**
   template if asked.
3. StackBlitz will run `npm install` automatically. Add env vars in
   StackBlitz under **Settings → Environment** (same names as
   `.env.example`), then restart the dev server.

## Deploy on Vercel

1. Push this folder to a GitHub / GitLab / Bitbucket repo.
2. In Vercel: **Add New → Project → Import** the repo.
   Framework preset: **Next.js**. No build settings need changing
   (`npm run build`, output is automatic).
3. Before deploying, add env vars in **Project Settings →
   Environment Variables** (see the list below). Redeploy after
   changing env vars.
4. Set your production domain in Vercel, then update
   `NEXTAUTH_URL` to that domain when you wire Google sign-in.

## Env vars to set in Vercel

| Variable | Required now? | Notes |
|---|---|---|
| `INSTRUCTOR_PASSCODE` | **Yes, before instructors sign up** | Strong random code, e.g. `openssl rand -hex 8`. Do **not** use a car registration, name or birthday. Change it if it ever leaks. |
| `STRIPE_SECRET_KEY` | For live card payments | From Stripe Dashboard → API keys, `sk_test_…` first, then `sk_live_…`. |
| `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY` | For live card payments | `pk_test_…` / `pk_live_…`. |
| `STRIPE_WEBHOOK_SECRET` | For card payments in production | Signing secret for the webhook endpoint (see "Stripe" below). Without it, webhook requests are accepted unverified — local dev only. |
| `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` | For Google sign-in | Google Cloud Console → OAuth 2.0 credentials. |
| `NEXTAUTH_URL` | For Google sign-in | Your Vercel domain, e.g. `https://learn-to-pass-with-us-2.vercel.app`. |
| `NEXTAUTH_SECRET` | For Google sign-in | Random: `openssl rand -base64 32`. (Auth.js v5 also accepts `AUTH_SECRET`.) |
| `GOOGLE_CALENDAR_ID` | For live availability | Calendar ID of the Connecteam calendar in Google Calendar. |
| `GOOGLE_SERVICE_ACCOUNT_KEY` | For live availability + booked-lessons writes | Service-account JSON key as one single-line string; share the Connecteam calendar with it read-only ("See all event details") and the booked-lessons calendar with "Make changes to events". |
| `BOOKED_LESSONS_CALENDAR_ID` | For the booked-lessons calendar | Calendar ID of a separate calendar, e.g. "Learn To Pass With Us — Booked Lessons". |
| `POSTGRES_URL` | For production data | Added automatically by the Vercel Postgres integration (Storage → Create Database). The schema is created on first request — see "Database" below. |

**No real secrets are in this repo.** `.env.example` contains placeholders
only. Never commit `.env.local`.

## Stripe — card payments (live, test-mode ready)

Card payments use Stripe Checkout — no card details are ever handled
by this site.

**How it works:**

1. The pupil picks "Pay by card" on `/book`. The booking page POSTs
   the lesson to `POST /api/stripe/checkout`, which creates a Checkout
   session in GBP at the server-side price (£40 / £60 / £80, or the
   pupil's custom price) and returns Stripe's payment URL.
2. The pupil pays on Stripe and is sent back to `/book/success`,
   which checks the session with `GET /api/stripe/verify` and shows
   the confirmed booking (or a clear pending / not-paid message).
3. Stripe also calls `POST /api/stripe/webhook` with
   `checkout.session.completed`. The webhook verifies Stripe's
   signature (when `STRIPE_WEBHOOK_SECRET` is set), then creates the
   lesson with the same shared logic as `POST /api/bookings`
   (`lib/bookings.ts` — availability is re-checked server-side, and a
   lesson is never created twice for the same Checkout session).

**To set it up (test mode first):**

1. In the Stripe Dashboard, use the test keys: `sk_test_…` as
   `STRIPE_SECRET_KEY` and `pk_test_…` as
   `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY` in Vercel, then redeploy.
2. Test card: **4242 4242 4242 4242**, any future expiry, any CVC.
   Book a lesson by card and check it appears on the dashboard.
3. Add the webhook: Stripe Dashboard → Developers → Webhooks → Add
   endpoint `https://<your-domain>/api/stripe/webhook`, event
   `checkout.session.completed`. Copy the signing secret (`whsec_…`)
   into `STRIPE_WEBHOOK_SECRET` in Vercel and redeploy. Until the
   webhook is live, card-paid lessons only appear after Stripe's
   confirmation reaches the site — the success page will say the
   lesson is being confirmed.
4. To test the webhook locally: `stripe listen --forward-to
   localhost:3000/api/stripe/webhook` (Stripe CLI), which prints a
   test `whsec_…` to use as `STRIPE_WEBHOOK_SECRET` locally.
5. When test mode works, swap the keys for live keys (`sk_live_…` /
   `pk_live_…`) and create the webhook endpoint again in live mode.

## Google sign-in — Auth.js v5 (live)

"Continue with Google" on `/login` and `/signup` uses Auth.js v5
(`next-auth@beta`, `lib/auth.ts`, `app/api/auth/[...nextauth]`).

**To set it up:**

1. In Google Cloud Console → APIs & Services → Credentials, create an
   **OAuth client ID** (Web application).
2. Add the Authorised redirect URI for each domain you use:
   `http://localhost:3000/api/auth/callback/google` and
   `https://learn-to-pass-with-us-2.vercel.app/api/auth/callback/google`.
3. Set `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `NEXTAUTH_URL`
   (your Vercel domain) and `NEXTAUTH_SECRET` (random,
   `openssl rand -base64 32`) in Vercel, then redeploy.
4. New Google users are created as **pupils** by default. Instructors
   still sign up with the passcode — Google sign-in never promotes
   anyone to instructor. The demo email login on `/login` keeps
   working alongside Google sign-in.

## Google Calendar / Connecteam — availability

Mark is in full-time employment as a coach driver. His work rota is in
**Connecteam**, which he subscribes to in Google Calendar. That calendar
is the source of truth for when he is *not* free to teach, and the site
reads it live (`lib/google-calendar.ts` → `fetchWorkShifts()`, called
by `getWorkShifts()` in `lib/availability.ts`) for the next 14 days.
The 1-hour buffer either side of each shift, the flat 30-minute gap
(different pupils) and the travel-time check in that file already apply
to whatever shifts are returned. Booked lessons are already layered on
top in that file.

**To wire it live:**

1. In Google Cloud Console, enable the **Google Calendar API** for the
   "Learn To Pass With Us" project (the same project as the Google
   sign-in credentials): APIs & Services → Library → Google Calendar
   API → Enable.
2. In the same project, create a **service account**: IAM & Admin →
   Service Accounts → Create. No role is needed on the project itself
   — access comes from sharing the calendars with it (step 4). Then
   open the service account → Keys → Add key → JSON, and download it.
3. Set `GOOGLE_SERVICE_ACCOUNT_KEY` in Vercel to the **whole JSON key
   pasted as one single-line string** (see `.env.example`). It is a
   credential — never commit it.
4. In Google Calendar, share the Connecteam calendar with the service
   account's email (`...@....iam.gserviceaccount.com`) with
   **"See all event details"** (read-only). Sharing must be done from
   the Google account that owns the calendar subscription
   (`mark.trist1981@gmail.com`).
5. In Google Calendar, open **Settings → the Connecteam calendar** and
   copy its **Calendar ID** (it looks like an email address, often
   ending `@import.calendar.google.com`). Set `GOOGLE_CALENDAR_ID` to
   that ID in Vercel, then redeploy.
6. Until the three env vars are set, the site uses the **demo
   fallback**: Seven days a week, 07:00–18:00 (30-minute start grid),
   with Mark's real Connecteam shifts blocked plus 1 hour either side
   — e.g. 2026-12-09 08:30–16:30 leaves no 1-hour+ lesson slot that
   day, by design — and any booked lesson blocked, with the flat
   30-minute gap (different pupils) and travel rules applied. The
   booking page labels this as demo availability. If the live read
   fails at runtime (e.g. Google is briefly unreachable), the site
   logs a warning and falls back to the demo rota rather than
   breaking the booking page.
7. Travel time: replace `estimateTravelMinutes()` in `lib/travel.ts`
   with a routing-API call (previous lesson's drop-off → next
   lesson's pickup). The 30-minute maximum is `MAX_TRAVEL_MINUTES`.

## Booked-lessons calendar (separate calendar)

Every booked lesson is also written to its own Google Calendar so Mark
can see lessons at a glance, separate from his work rota. This is live
in the code — no placeholder left:

1. In Google Calendar, create a new calendar called
   **"Learn To Pass With Us — Booked Lessons"** (from the account
   that will own it).
2. Share it with the same service account email as above, this time
   with **"Make changes to events"** (the site needs to add, amend
   and delete events on it).
3. Copy its Calendar ID and set `BOOKED_LESSONS_CALENDAR_ID` in
   Vercel, alongside `GOOGLE_SERVICE_ACCOUNT_KEY`, then redeploy.
4. What happens: when a lesson is booked — cash via
   `POST /api/bookings` or card via the Stripe webhook (both go
   through `createBookedLesson()` in `lib/bookings.ts`) — the site
   creates an event "Driving lesson — {pupil name}" with pickup,
   drop-off, price and payment method, and stores the Google event id
   on the lesson (`google_event_id`). Amending a lesson updates its
   event; cancelling deletes it (`PATCH /api/bookings`). If a lesson
   was booked before live writing was set up (or a write failed), the
   next amend — or a Stripe webhook retry — creates the missing event.
5. Calendar writes are **best-effort**: if the write fails (bad
   sharing, Google down), the failure is logged and the booking still
   succeeds — a lesson is never lost to a calendar problem. Without
   the env vars set, no events are written at all. Pupils still get
   their own .ics / Google Calendar link per lesson.

## Database — Vercel Postgres

All data lives in Vercel Postgres ("learn-to-pass-db"), not in the
server's memory — that is what was making the schedule page miss
lessons the dashboard showed (each Vercel server copy had its own
in-memory store). Tables: `users`, `lessons`, `messages`,
`pupil_prices`, `time_requests`, `progress` (see `lib/db.ts`).

1. In Vercel: **Storage → Create Database → Postgres**, name it
   `learn-to-pass-db`, and connect it to the project. The
   integration adds `POSTGRES_URL` (plus `POSTGRES_URL_NON_POOLING`
   and `DATABASE_URL`) to Production, Preview and Development.
2. No migration to run: the tables and the demo seed data (demo
   pupil, instructor Mark, the seeded 2026-12-10 10:00 lesson, the
   welcome message, and the progress levels from Mark's screenshots)
   are created automatically on the first request that touches the
   database (`ensureSchema()` in `lib/db.ts` — `CREATE TABLE IF NOT
   EXISTS` + `INSERT ... ON CONFLICT DO NOTHING`).
3. Local dev: copy the connection values into `.env.local`
   (Storage → the database → `.env.local`) or run
   `vercel env pull`. Without them the site still builds, but data
   pages show a "database not reachable" message.
4. Bookings are atomic: `createBookedLesson()` (`lib/bookings.ts`)
   takes an advisory lock for the lesson's date inside one
   transaction, re-checks the slot against the lessons read in that
   transaction, then inserts — so two pupils booking the same slot
   at the same moment cannot both succeed, and a lesson is never
   created twice for the same Stripe Checkout session.

## What still needs real keys before going live

- **Stripe** — live Checkout code is in `app/api/stripe/checkout/route.ts`.
  Add test keys first, test a checkout with card 4242 4242 4242 4242,
  add the webhook (`/api/stripe/webhook`, event
  `checkout.session.completed`) and its signing secret, then swap to
  live keys. Cash payments already work.
- **Google sign-in** — Auth.js v5 (`next-auth@beta`) is wired in
  `lib/auth.ts`. Add the Google OAuth credentials, `NEXTAUTH_URL` and
  `NEXTAUTH_SECRET` in Vercel; see "Google sign-in" above.
- **Biometrics / passkeys** — WebAuthn (`@simplewebauthn/*`); the
  button is a placeholder. Biometrics never leave the user's device.
- **Database** — Vercel Postgres (`lib/db.ts`, `lib/data.ts`).
  Users, lessons, messages, per-pupil prices, time requests and
  progress all live in Postgres, so every server copy sees the
  same data and nothing is lost on a redeploy. Bookings are
  atomic: the availability re-check and the lesson insert run in
  one transaction (see `lib/bookings.ts`), so two pupils cannot
  take the same slot. The database must exist in Vercel first
  (Storage → Create Database → Postgres, "learn-to-pass-db") —
  the integration adds `POSTGRES_URL` automatically.
- **Licence uploads** — wire file storage (Vercel Blob / S3); the upload
  input is present but files are not stored in the demo.
- **Real terms, real car photo** — replace the
  placeholder terms (`app/terms/page.tsx`) and `public/car.jpg` with Mark's versions.
- **Instructor passcode** — set `INSTRUCTOR_PASSCODE` in Vercel; do not
  share it publicly, and change it if it is ever shared.

## Project structure

```
app/            Pages: home, signup, login, book (+ /book/success),
                schedule, dashboard, progress, messages, licence,
                settings, terms
app/api/        API routes: auth/signup, auth/[...nextauth],
                auth/config, availability, bookings, messages,
                stripe/checkout, stripe/webhook, stripe/verify,
                calendar/ics, account, pricing, progress, pupil
components/     TermsModal, AddToCalendar
lib/            types, data (Postgres store), db (Vercel Postgres
                client + schema), auth, availability, bookings
                (shared lesson creation), pricing, theory, calendar (.ics),
                progress (sections, topics, levels, percentages)
public/car.jpg  Hero image — likeness of a black 2007 VW Golf GTI
.env.example    All env vars, placeholders only
```
