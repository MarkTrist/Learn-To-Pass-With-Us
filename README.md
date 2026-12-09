# Learn To Pass With Us — Driving School Website

A Next.js (App Router, TypeScript) booking website for Mark's driving
school, **Learn To Pass With Us**. Ready to import into StackBlitz and
deploy on Vercel. No real secrets, keys or personal data are in this repo.

> **Status: working demo / starter.** All pages, booking, messaging,
> progress, licence and account-deletion flows work with demo data.
> Stripe, Google sign-in and live Google Calendar are wired as
> placeholders — see "What still needs real keys" below.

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
- **Google sign-in placeholder** — buttons are present; wire Auth.js
  (see below). **Biometrics / passkey placeholder** — button on the login
  page; wire WebAuthn (see `lib/auth.ts`).
- **Booking** (`app/book`, `app/api/bookings`) — enter pickup **and**
  drop-off addresses first (both required), pick a length, then times
  appear for that date. Pay by card or cash. Cancel / amend from the
  Dashboard (`app/dashboard`). If no time works, pupils can
  **request another time** (`app/api/time-requests`).
- **Payments** — Stripe Checkout placeholder (`app/api/stripe/checkout`)
  plus a **cash option** (lesson is marked "cash due" until paid in
  person). Prices: 1 hour £40, 1.5 hours £60, 2 hours £80 — see
  `lib/pricing.ts`. The instructor can set a **different price per
  pupil** per lesson length at `/pricing` (`app/api/pricing`); a custom
  price always wins for that pupil.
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
  thread. Demo data is in-memory; move to a database for production.
- **Progress** (`app/progress`) — placeholder layout with the standard
  topics and a 0–3 scale. Mark has a screenshot of the layout he wants;
  send it and this page will be rebuilt to match it.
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
| `STRIPE_WEBHOOK_SECRET` | Optional | When you add a Stripe webhook. |
| `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` | For Google sign-in | Google Cloud Console → OAuth 2.0 credentials. |
| `NEXTAUTH_URL` | For Google sign-in | Your Vercel domain, e.g. `https://learn-to-pass-with-us.vercel.app`. |
| `NEXTAUTH_SECRET` | For Google sign-in | Random: `openssl rand -base64 32`. |
| `GOOGLE_CALENDAR_ID` | For live availability | Calendar ID of the Connecteam calendar in Google Calendar. |
| `GOOGLE_SERVICE_ACCOUNT_KEY` | For live availability (API) | Service-account key; share the calendar with it read-only. |
| `BOOKED_LESSONS_CALENDAR_ID` | For the booked-lessons calendar | Calendar ID of a separate calendar, e.g. "Learn To Pass With Us — Booked Lessons". |
| `DATABASE_URL` | For production data | When you move off the in-memory demo store. |

**No real secrets are in this repo.** `.env.example` contains placeholders
only. Never commit `.env.local`.

## Google Calendar / Connecteam — availability

Mark is in full-time employment as a coach driver. His work rota is in
**Connecteam**, which he subscribes to in Google Calendar. That calendar
is the source of truth for when he is *not* free to teach.

**To wire it live:**

1. In Google Calendar, open **Settings → the Connecteam calendar** and
   copy its **Calendar ID** (it looks like an email address, often
   ending `@import.calendar.google.com`).
2. Set `GOOGLE_CALENDAR_ID` to that ID in Vercel.
3. For API access, create a Google Cloud **service account**, share the
   Connecteam calendar with that service account's email (read-only),
   and set `GOOGLE_SERVICE_ACCOUNT_KEY`.
4. In `lib/availability.ts`, replace `getWorkShifts()`'s demo rota
   with a Google Calendar `events.list` call for the next 14 days
   (use the `googleapis` package). The 1-hour buffer either side of
   each shift, the flat 30-minute gap (different pupils) and the travel-time check
   in that file already apply to whatever shifts are returned.
   Booked lessons are already layered on top in that file.
5. Until then, the site uses the **demo fallback**: Seven days a week, 07:00–18:00
   (30-minute start grid), with Mark's real Connecteam shifts blocked
   plus 1 hour either side — e.g. 2026-12-09 08:30–16:30 leaves no
   1-hour+ lesson slot that day, by design — and any booked lesson
   blocked, with the flat 30-minute gap (different pupils) and travel rules applied. The booking
   page labels this as demo availability.
6. Travel time: replace `estimateTravelMinutes()` in `lib/travel.ts`
   with a routing-API call (previous lesson's drop-off → next
   lesson's pickup). The 30-minute maximum is `MAX_TRAVEL_MINUTES`.

## Booked-lessons calendar (separate calendar)

Booked lessons should also appear on their own Google Calendar so Mark
can see them at a glance, separate from his work rota:

1. In Google Calendar, create a new calendar called
   **"Learn To Pass With Us — Booked Lessons"**.
2. Copy its Calendar ID and set `BOOKED_LESSONS_CALENDAR_ID` in Vercel.
3. In `app/api/bookings/route.ts` (see the comment in `POST`), create
   the event on that calendar via the Google Calendar API when a lesson
   is booked, and update / delete it in `PATCH` when a lesson is amended
   or cancelled. Pupils still get their own .ics / Google Calendar link
   per lesson.

## What still needs real keys before going live

- **Stripe** — test keys first, then live keys; uncomment the live
  Checkout code in `app/api/stripe/checkout/route.ts` and test a
  checkout in Stripe test mode. Cash payments already work.
- **Google sign-in** — Auth.js (`next-auth@beta`) + Google OAuth
  credentials; see `lib/auth.ts` for the exact steps.
- **Biometrics / passkeys** — WebAuthn (`@simplewebauthn/*`); the
  button is a placeholder. Biometrics never leave the user's device.
- **Database** — the demo store (`lib/data.ts`) is in-memory and resets
  on server restart. Move to Vercel Postgres / Supabase for production,
  keeping the same function names in `lib/data.ts`.
- **Licence uploads** — wire file storage (Vercel Blob / S3); the upload
  input is present but files are not stored in the demo.
- **Real terms, real car photo, progress screenshot** — replace the
  placeholder terms (`app/terms/page.tsx`), `public/car.jpg`, and the
  progress layout (`app/progress/page.tsx`) with Mark's versions.
- **Instructor passcode** — set `INSTRUCTOR_PASSCODE` in Vercel; do not
  share it publicly, and change it if it is ever shared.

## Project structure

```
app/            Pages: home, signup, login, book, schedule, dashboard,
                progress, messages, licence, settings, terms
app/api/        API routes: auth/signup, availability, bookings,
                messages, stripe/checkout, calendar/ics, account
components/     TermsModal, AddToCalendar
lib/            types, data (demo store), auth, availability, calendar (.ics)
public/car.jpg  Hero image — likeness of a black 2007 VW Golf GTI
.env.example    All env vars, placeholders only
```
