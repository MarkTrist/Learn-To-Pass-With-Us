import { sql, db } from "@vercel/postgres";
import type { VercelPoolClient } from "@vercel/postgres";

/**
 * Database — Vercel Postgres.
 *
 * The Vercel Postgres integration adds the connection variables to
 * the project automatically (POSTGRES_URL and friends) — see
 * .env.example / README "Database". No database is needed at build
 * time: the `sql` client is only created here, and nothing connects
 * until a request actually runs a query, so `npm run build` passes
 * with no DATABASE_URL / POSTGRES_URL set.
 *
 * Every data-access function in lib/data.ts calls ensureSchema()
 * first. It is idempotent (CREATE TABLE IF NOT EXISTS + INSERT ...
 * ON CONFLICT DO NOTHING) and runs once per server instance, so
 * the schema — and the demo seed data — are created automatically
 * on the first request after a deploy. There is no separate
 * migration step to run.
 *
 * Tables: users, lessons, messages, pupil_prices, time_requests,
 * progress, site_settings, hour_credits. See the CREATE TABLE
 * statements in initSchema() below.
 */

export { sql };

export type DbClient = VercelPoolClient;

/** True when a Postgres connection string is configured. */
export function isDatabaseConfigured(): boolean {
  return Boolean(process.env.POSTGRES_URL || process.env.POSTGRES_URL_NON_POOLING);
}

const CREATE_TABLES_SQL = `
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT,
  role TEXT NOT NULL CHECK (role IN ('pupil', 'instructor')),
  terms_accepted_at TIMESTAMPTZ,
  theory_pass_date TEXT,
  driving_test_datetime TEXT,
  licence_checked_at TIMESTAMPTZ,
  licence_checked_by TEXT,
  vision_checked_at TIMESTAMPTZ,
  vision_checked_by TEXT,
  home_address TEXT,
  saved_addresses JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS lessons (
  id TEXT PRIMARY KEY,
  pupil_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  pupil_name TEXT NOT NULL,
  instructor_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  date TEXT NOT NULL,
  start_time TEXT NOT NULL,
  duration_minutes INTEGER NOT NULL,
  pickup TEXT NOT NULL,
  dropoff TEXT,
  status TEXT NOT NULL DEFAULT 'booked',
  payment_method TEXT NOT NULL,
  payment_status TEXT NOT NULL,
  price_gbp INTEGER NOT NULL,
  notes TEXT,
  stripe_session_id TEXT UNIQUE,
  google_event_id TEXT,
  hours_drawn_minutes INTEGER NOT NULL DEFAULT 0,
  own_car BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS lessons_date_idx ON lessons (date);
CREATE INDEX IF NOT EXISTS lessons_pupil_idx ON lessons (pupil_id);

CREATE TABLE IF NOT EXISTS messages (
  id TEXT PRIMARY KEY,
  thread_id TEXT NOT NULL,
  from_id TEXT NOT NULL,
  from_name TEXT NOT NULL,
  to_id TEXT NOT NULL,
  body TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  read_at TIMESTAMPTZ
);
-- Read/unread markers (Dec 2026): read_at is set when the
-- recipient opens the thread; NULL = unread. Additive, so
-- existing messages and accounts are untouched.
ALTER TABLE messages ADD COLUMN IF NOT EXISTS read_at TIMESTAMPTZ;
CREATE INDEX IF NOT EXISTS messages_unread_idx
  ON messages (to_id) WHERE read_at IS NULL;

CREATE TABLE IF NOT EXISTS pupil_prices (
  pupil_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  duration_minutes INTEGER NOT NULL,
  price_gbp INTEGER NOT NULL,
  PRIMARY KEY (pupil_id, duration_minutes)
);

CREATE TABLE IF NOT EXISTS time_requests (
  id TEXT PRIMARY KEY,
  pupil_id TEXT NOT NULL,
  pupil_name TEXT NOT NULL,
  date TEXT NOT NULL,
  preferred_time TEXT,
  duration_minutes INTEGER NOT NULL,
  pickup TEXT NOT NULL,
  dropoff TEXT NOT NULL,
  note TEXT,
  status TEXT NOT NULL DEFAULT 'pending',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS progress (
  pupil_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  topic_key TEXT NOT NULL,
  level INTEGER NOT NULL DEFAULT 0 CHECK (level >= 0 AND level <= 4),
  note TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (pupil_id, topic_key)
);

CREATE TABLE IF NOT EXISTS site_settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS hour_credits (
  id TEXT PRIMARY KEY,
  pupil_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  minutes INTEGER NOT NULL,
  amount_gbp INTEGER NOT NULL DEFAULT 0,
  kind TEXT NOT NULL,
  lesson_id TEXT,
  stripe_session_id TEXT UNIQUE,
  note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS hour_credits_pupil_idx ON hour_credits (pupil_id);

CREATE TABLE IF NOT EXISTS blocked_times (
  id TEXT PRIMARY KEY,
  date_from TEXT NOT NULL,
  date_to TEXT NOT NULL,
  start_time TEXT,
  end_time TEXT,
  note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS blocked_times_dates_idx ON blocked_times (date_from, date_to);

CREATE TABLE IF NOT EXISTS password_resets (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at TIMESTAMPTZ NOT NULL,
  used_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Practice routes (Dec 2026) — Mark's RouteReady loops, built into
-- the site. Practice loops around the Chichester test area, never
-- claimed as official DVSA test routes.
CREATE TABLE IF NOT EXISTS practice_routes (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  difficulty TEXT NOT NULL CHECK (difficulty IN ('Easy', 'Moderate', 'Challenging')),
  area TEXT,
  duration_label TEXT,
  distance_label TEXT,
  skills TEXT,
  notes TEXT,
  start_point TEXT,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- A pupil's own tricky junctions to practise / mark mastered.
CREATE TABLE IF NOT EXISTS pupil_junctions (
  id TEXT PRIMARY KEY,
  pupil_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  notes TEXT,
  status TEXT NOT NULL DEFAULT 'to_practise' CHECK (status IN ('to_practise', 'mastered')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS pupil_junctions_pupil_idx ON pupil_junctions (pupil_id);
-- RouteReady map pins (Dec 2026): optional pin position + type.
ALTER TABLE pupil_junctions ADD COLUMN IF NOT EXISTS lat DOUBLE PRECISION;
ALTER TABLE pupil_junctions ADD COLUMN IF NOT EXISTS lng DOUBLE PRECISION;
ALTER TABLE pupil_junctions ADD COLUMN IF NOT EXISTS junction_type TEXT;

-- Web Push subscriptions (Dec 2026) — one row per device/browser
-- a user has enabled notifications on. Endpoint is unique; rows
-- are deleted when the push service reports them expired (410)
-- or the user turns notifications off. Cascade-deletes with user.
CREATE TABLE IF NOT EXISTS push_subscriptions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  endpoint TEXT NOT NULL UNIQUE,
  p256dh TEXT NOT NULL,
  auth TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS push_subscriptions_user_idx ON push_subscriptions (user_id);

-- Passkeys / biometrics (Dec 2026) — public keys only; fingerprint
-- or face never leaves the device. Challenges are short-lived.
CREATE TABLE IF NOT EXISTS passkeys (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  credential_id TEXT NOT NULL UNIQUE,
  public_key TEXT NOT NULL,
  counter BIGINT NOT NULL DEFAULT 0,
  transports TEXT,
  device_name TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS passkeys_user_idx ON passkeys (user_id);
-- Slot alerts (Dec 2026): pupil opt-in + a log enforcing
-- max 3 alerts/pupil/day and never the same slot twice.
ALTER TABLE users ADD COLUMN IF NOT EXISTS slot_alerts BOOLEAN NOT NULL DEFAULT FALSE;
-- Manual pupil add (Jan 2027): optional mobile + invite-pending
-- flag for pupils Mark adds by hand who have not yet set a
-- password via their one-time invite link. Additive only.
ALTER TABLE users ADD COLUMN IF NOT EXISTS mobile TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS invite_pending BOOLEAN NOT NULL DEFAULT FALSE;
-- Manual add with no email yet (Jan 2027): Mark may not know a
-- pupil's email/surname/address when he adds them. Email becomes
-- nullable (Postgres UNIQUE still allows many NULLs); the invite
-- link is copy-paste only until an email is added.
ALTER TABLE users ALTER COLUMN email DROP NOT NULL;
CREATE TABLE IF NOT EXISTS slot_alert_log (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  slot_key TEXT NOT NULL,
  sent_on TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (user_id, slot_key)
);
CREATE INDEX IF NOT EXISTS slot_alert_log_user_day_idx ON slot_alert_log (user_id, sent_on);

-- Open rest days (Dec 2026): days Mark has explicitly opened for
-- lessons. A day with no Connecteam shift is blocked unless it
-- is listed here (or Connecteam carries a rest-day entry).
CREATE TABLE IF NOT EXISTS open_days (
  date TEXT PRIMARY KEY,
  note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Rota watch (Dec 2026): Connecteam days already seen by the
-- daily cron, so pupils are alerted once when a shift first
-- appears inside the 14-day booking window, not every day the
-- window rolls forward.
CREATE TABLE IF NOT EXISTS known_rota_days (
  date TEXT PRIMARY KEY,
  first_seen_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS webauthn_challenges (
  id TEXT PRIMARY KEY,
  user_id TEXT,
  challenge TEXT NOT NULL,
  kind TEXT NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL
);
`;

/**
 * Seed data — the instructor account only. The demo pupil, demo
 * lesson, demo message and demo progress levels used to be seeded
 * here too; they were removed when the site went live for real
 * pupils (Dec 2026), because a real pupil must never see a "Demo
 * Pupil" lesson on their schedule. Idempotent: every insert is
 * ON CONFLICT DO NOTHING, so running it again (new deploy, new
 * server instance) changes nothing.
 */
async function seedDemoData() {
  // The instructor (Mark). The email is his real driving-school
  // Google address, so signing in with Google finds this account
  // and keeps the instructor role (see lib/auth.ts) instead of
  // creating a second, pupil, account for the same email.
  await sql`
    INSERT INTO users (id, name, email, role, created_at)
    VALUES ('instructor-1', 'Mark', 'marktrist.adi@gmail.com', 'instructor', now())
    ON CONFLICT (id) DO NOTHING`;
  // One-time migration (Dec 2026): the instructor row used to carry
  // a placeholder address (instructor@learntopasswithus.example).
  // Point it at Mark's real address so Google sign-in lands on the
  // instructor account.
  await sql`
    UPDATE users SET email = 'marktrist.adi@gmail.com'
    WHERE id = 'instructor-1' AND email = 'instructor@learntopasswithus.example'`;

  // Instructor qualification — Mark currently holds no trainee
  // licence and teaches free of charge while training to become an
  // ADI, so the starting value is "free" (see lib/types.ts).
  // Seeded once only: ON CONFLICT DO NOTHING means a later change
  // Mark makes on the settings page is never overwritten by a
  // redeploy.
  await sql`
    INSERT INTO site_settings (key, value, updated_at)
    VALUES ('instructor_status', 'free', now())
    ON CONFLICT (key) DO NOTHING`;
  // One-time migration (Dec 2026): the first version of this
  // setting seeded 'trainee', but Mark holds no pink licence yet.
  // Move a stored 'trainee' to 'free' once; the marker key means
  // this never runs again, so a 'trainee' Mark chooses later (when
  // he does hold a licence) is never overwritten.
  await sql`
    UPDATE site_settings SET value = 'free', updated_at = now()
    WHERE key = 'instructor_status' AND value = 'trainee'
      AND NOT EXISTS (SELECT 1 FROM site_settings WHERE key = 'instructor_status_v2')`;
  await sql`
    INSERT INTO site_settings (key, value, updated_at)
    VALUES ('instructor_status_v2', '1', now())
    ON CONFLICT (key) DO NOTHING`;

  // The three RouteReady practice loops Mark started with (Dec
  // 2026). Seeded once only, guarded by a marker setting, so a
  // route Mark amends or deletes on the Routes page is never put
  // back by a redeploy.
  const { rows: routeSeed } = await sql`
    SELECT 1 FROM site_settings WHERE key = 'practice_routes_seeded'`;
  if (routeSeed.length === 0) {
    await sql`
      INSERT INTO practice_routes (id, name, difficulty, area, duration_label, distance_label, skills, notes, start_point, sort_order)
      VALUES
        ('route-chichester-east', 'Chichester east loop', 'Moderate', 'Chichester east', '20–30 min', '~4.4 miles', 'Roundabouts', 'Practice loop around the east side of Chichester — roundabouts and busier junctions.', 'Chichester, West Sussex', 1),
        ('route-fishbourne-west', 'Fishbourne & west loop', 'Easy', 'Fishbourne & west Chichester', '20–30 min', '~4.4 miles', 'Local roads', 'A gentler loop on local roads through Fishbourne and west Chichester.', 'Fishbourne, Chichester', 2),
        ('route-lavant-north', 'Lavant & north loop', 'Challenging', 'Lavant & north Chichester', '30–40 min', '~6.7 miles', 'Country roads', 'Longer loop north through Lavant — country roads, bends and changing speed limits.', 'Lavant, Chichester', 3)
      ON CONFLICT (id) DO NOTHING`;
    await sql`
      INSERT INTO site_settings (key, value, updated_at)
      VALUES ('practice_routes_seeded', '1', now())
      ON CONFLICT (key) DO NOTHING`;
  }
}

async function initSchema(): Promise<void> {
  if (!isDatabaseConfigured()) {
    throw new Error(
      "Postgres is not configured — POSTGRES_URL is missing. " +
        "Create a Vercel Postgres database (Storage → Create Database) " +
        "so the integration adds the connection variables, or set POSTGRES_URL locally.",
    );
  }
  await sql.query(CREATE_TABLES_SQL);
  // Column added after the first Postgres deploy (booked-lessons
  // calendar events) — existing databases gain it here.
  await sql`ALTER TABLE lessons ADD COLUMN IF NOT EXISTS google_event_id TEXT`;
  // Column added for pupil archiving (Dec 2026) — existing
  // databases gain it here.
  await sql`ALTER TABLE users ADD COLUMN IF NOT EXISTS archived_at TIMESTAMPTZ`;
  // Column added for split lessons (part banked hours, part paid).
  await sql`ALTER TABLE lessons ADD COLUMN IF NOT EXISTS hours_drawn_minutes INTEGER NOT NULL DEFAULT 0`;
  await sql`ALTER TABLE lessons ADD COLUMN IF NOT EXISTS own_car BOOLEAN NOT NULL DEFAULT FALSE`;
  // Columns added for test bookings and reminder emails (Dec 2026).
  await sql`ALTER TABLE lessons ADD COLUMN IF NOT EXISTS is_test BOOLEAN NOT NULL DEFAULT FALSE`;
  await sql`ALTER TABLE lessons ADD COLUMN IF NOT EXISTS reminder_sent_at TIMESTAMPTZ`;
  await sql`ALTER TABLE lessons ADD COLUMN IF NOT EXISTS outside_alert_sent_at TIMESTAMPTZ`;
  // One-time backfill for read/unread markers (Dec 2026): every
  // message that existed before read_at was added counts as read
  // (read_at = when it was sent), so nobody's Messages badge
  // lights up with a backlog of old messages on deploy. The
  // marker key means this never runs again — genuinely unread
  // new messages stay unread.
  await sql`
    UPDATE messages SET read_at = created_at
    WHERE read_at IS NULL
      AND NOT EXISTS (SELECT 1 FROM site_settings WHERE key = 'messages_read_backfilled')`;
  await sql`
    INSERT INTO site_settings (key, value, updated_at)
    VALUES ('messages_read_backfilled', '1', now())
    ON CONFLICT (key) DO NOTHING`;
  await seedDemoData();
}

// Run the schema init at most once per server instance; if it
// fails (e.g. the database is briefly unreachable), the next
// request retries instead of caching the failure.
let schemaPromise: Promise<void> | null = null;

export function ensureSchema(): Promise<void> {
  if (!schemaPromise) {
    schemaPromise = initSchema().catch((err) => {
      schemaPromise = null;
      throw err;
    });
  }
  return schemaPromise;
}

/**
 * Run fn inside a single database transaction on one pooled
 * connection. Commits on success, rolls back on any error.
 * Used by the atomic booking in lib/bookings.ts (the availability
 * re-check and the lesson insert must happen together) and by
 * account deletion.
 */
export async function runInTransaction<T>(fn: (client: DbClient) => Promise<T>): Promise<T> {
  await ensureSchema();
  const client = await db.connect();
  try {
    await client.sql`BEGIN`;
    const result = await fn(client);
    await client.sql`COMMIT`;
    return result;
  } catch (err) {
    await client.sql`ROLLBACK`.catch(() => undefined);
    throw err;
  } finally {
    client.release();
  }
}
