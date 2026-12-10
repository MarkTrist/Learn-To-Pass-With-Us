import { sql, db } from "@vercel/postgres";
import type { VercelPoolClient } from "@vercel/postgres";
import { SEED_PROGRESS_LEVELS } from "./progress";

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
 * progress, site_settings. See the CREATE TABLE statements in initSchema() below.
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
  licence_status TEXT,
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
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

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
`;

/**
 * Demo seed data — the same demo pupil, instructor, lesson,
 * message and progress levels the old in-memory store had.
 * Idempotent: every insert is ON CONFLICT DO NOTHING, so running
 * it again (new deploy, new server instance) changes nothing.
 */
async function seedDemoData() {
  // Demo instructor (Mark) and demo pupil — same ids, emails and
  // roles as the old in-memory store. No passwords: the demo login
  // is email-only and Google sign-in creates users (see lib/auth.ts).
  await sql`
    INSERT INTO users (id, name, email, role, created_at)
    VALUES ('instructor-1', 'Mark', 'instructor@learntopasswithus.example', 'instructor', now())
    ON CONFLICT (id) DO NOTHING`;
  await sql`
    INSERT INTO users (id, name, email, role, terms_accepted_at, licence_status, home_address, saved_addresses, created_at)
    VALUES (
      'pupil-1', 'Demo Pupil', 'pupil@example.com', 'pupil', now(), 'not-started',
      '12 Example Street, Bognor Regis PO21 1AA',
      ${JSON.stringify([
        { label: "Home", address: "12 Example Street, Bognor Regis PO21 1AA" },
        { label: "College", address: "Chichester College, Westgate Fields, Chichester PO19 1SB" },
      ])}::jsonb,
      now()
    )
    ON CONFLICT (id) DO NOTHING`;

  // Seeded lesson: 2026-12-10 10:00–11:00, £40, cash due.
  await sql`
    INSERT INTO lessons (id, pupil_id, pupil_name, instructor_id, date, start_time, duration_minutes, pickup, dropoff, status, payment_method, payment_status, price_gbp, notes, created_at)
    VALUES (
      'lesson-1', 'pupil-1', 'Demo Pupil', 'instructor-1', '2026-12-10', '10:00', 60,
      '12 Example Street, Bognor Regis PO21 1AA',
      'Chichester College, Westgate Fields, Chichester PO19 1SB',
      'booked', 'cash', 'cash-due', 40,
      'First lesson — controls and moving off.', now()
    )
    ON CONFLICT (id) DO NOTHING`;

  // Seeded welcome message.
  await sql`
    INSERT INTO messages (id, thread_id, from_id, from_name, to_id, body, created_at)
    VALUES (
      'msg-1', 'pupil-1__instructor-1', 'instructor-1', 'Mark', 'pupil-1',
      'Hi — looking forward to your lesson on Wednesday. Please bring your provisional licence.', now()
    )
    ON CONFLICT (id) DO NOTHING`;

  // Seeded progress for the demo pupil — the levels from Mark's
  // screenshots (see lib/progress.ts SEED_PROGRESS_LEVELS).
  for (const [topicKey, level] of Object.entries(SEED_PROGRESS_LEVELS)) {
    await sql`
      INSERT INTO progress (pupil_id, topic_key, level, updated_at)
      VALUES ('pupil-1', ${topicKey}, ${level}, now())
      ON CONFLICT (pupil_id, topic_key) DO NOTHING`;
  }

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
