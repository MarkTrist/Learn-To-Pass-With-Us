import { sql } from "./db";
import { ensureSchema, runInTransaction } from "./db";
import type { DbClient } from "./db";
import type { BlockedTime, HourCredit, Lesson, Message, OpenDay, ProgressItem, TimeRequest, User } from "./types";
import { PROGRESS_SECTIONS, PROGRESS_TOPIC_NAMES } from "./progress";

/**
 * DATA STORE — Vercel Postgres (see lib/db.ts).
 *
 * This used to be an in-memory demo store: module-level arrays that
 * reset on every server restart, and — worse on Vercel — lived only
 * in the memory of whichever server copy took the booking, so the
 * dashboard could show a lesson the schedule page (served by a
 * different copy) never saw. All data now lives in Postgres, shared
 * by every server copy and surviving deploys.
 *
 * The function names and shapes are the same as before, so the API
 * routes in app/api/* keep calling them the same way — the only
 * difference is that they are now async (a database round-trip)
 * and the old exported arrays (users, lessons, messages,
 * timeRequests, progress) are replaced by async getters
 * (getUsers, getLessons, getMessages, getTimeRequests,
 * getProgress). Nothing reads the store synchronously any more.
 *
 * The schema is created automatically on first use (ensureSchema in
 * lib/db.ts) — there is no migration step to run. No real user data,
 * secrets or payment details are stored here.
 */

// --- Row mapping (snake_case columns -> camelCase objects) -----------
function toIso(value: unknown): string | null {
  if (!value) return null;
  return value instanceof Date ? value.toISOString() : String(value);
}

function rowToUser(r: Record<string, unknown>): User {
  return {
    id: String(r.id),
    name: String(r.name),
    email: (r.email as string) || "",
    passwordHash: (r.password_hash as string | null) ?? null,
    role: r.role as User["role"],
    termsAcceptedAt: toIso(r.terms_accepted_at),
    theoryPassDate: (r.theory_pass_date as string) || undefined,
    drivingTestDateTime: (r.driving_test_datetime as string) || undefined,
    licenceCheckedAt: toIso(r.licence_checked_at),
    licenceCheckedBy: (r.licence_checked_by as string) || undefined,
    visionCheckedAt: toIso(r.vision_checked_at),
    visionCheckedBy: (r.vision_checked_by as string) || undefined,
    homeAddress: (r.home_address as string) || undefined,
    mobile: (r.mobile as string) || undefined,
    invitePending: Boolean(r.invite_pending),
    archivedAt: toIso(r.archived_at),
    slotAlerts: Boolean(r.slot_alerts),
    savedAddresses: (r.saved_addresses as User["savedAddresses"]) ?? [],
    createdAt: toIso(r.created_at) || new Date().toISOString(),
  };
}

function rowToLesson(r: Record<string, unknown>): Lesson {
  return {
    id: String(r.id),
    pupilId: String(r.pupil_id),
    pupilName: String(r.pupil_name),
    instructorId: String(r.instructor_id),
    date: String(r.date),
    startTime: String(r.start_time),
    durationMinutes: Number(r.duration_minutes),
    pickup: String(r.pickup),
    dropoff: (r.dropoff as string) || undefined,
    status: r.status as Lesson["status"],
    paymentMethod: r.payment_method as Lesson["paymentMethod"],
    paymentStatus: r.payment_status as Lesson["paymentStatus"],
    priceGbp: Number(r.price_gbp),
    hoursDrawnMinutes: Number(r.hours_drawn_minutes) || 0,
    ownCar: Boolean(r.own_car),
    isTest: Boolean(r.is_test),
    reminderSentAt: toIso(r.reminder_sent_at),
    outsideAlertSentAt: toIso(r.outside_alert_sent_at),
    notes: (r.notes as string) || undefined,
    stripeSessionId: (r.stripe_session_id as string) || undefined,
    googleEventId: (r.google_event_id as string) || undefined,
    createdAt: toIso(r.created_at) || new Date().toISOString(),
  };
}

function rowToMessage(r: Record<string, unknown>): Message {
  return {
    id: String(r.id),
    threadId: String(r.thread_id),
    fromId: String(r.from_id),
    fromName: String(r.from_name),
    toId: String(r.to_id),
    body: String(r.body),
    createdAt: toIso(r.created_at) || new Date().toISOString(),
    readAt: toIso(r.read_at),
  };
}

function rowToTimeRequest(r: Record<string, unknown>): TimeRequest {
  return {
    id: String(r.id),
    pupilId: String(r.pupil_id),
    pupilName: String(r.pupil_name),
    date: String(r.date),
    preferredTime: (r.preferred_time as string) || undefined,
    durationMinutes: Number(r.duration_minutes),
    pickup: String(r.pickup),
    dropoff: String(r.dropoff),
    note: (r.note as string) || undefined,
    status: r.status as TimeRequest["status"],
    createdAt: toIso(r.created_at) || new Date().toISOString(),
  };
}

function rowToProgress(r: Record<string, unknown>): ProgressItem {
  const topicKey = String(r.topic_key);
  return {
    id: `progress-${String(r.pupil_id)}-${topicKey}`,
    pupilId: String(r.pupil_id),
    topicKey,
    topic: PROGRESS_TOPIC_NAMES[topicKey] ?? topicKey,
    level: Number(r.level),
    note: (r.note as string) || undefined,
    updatedAt: toIso(r.updated_at) || new Date().toISOString(),
  };
}

// --- Users ---------------------------------------------------------------
export async function getUsers(): Promise<User[]> {
  await ensureSchema();
  const { rows } = await sql`SELECT * FROM users ORDER BY created_at`;
  return rows.map(rowToUser);
}

export async function getUserById(id: string): Promise<User | undefined> {
  await ensureSchema();
  const { rows } = await sql`SELECT * FROM users WHERE id = ${id}`;
  return rows[0] ? rowToUser(rows[0]) : undefined;
}

export async function findUserByEmail(email: string): Promise<User | undefined> {
  await ensureSchema();
  const { rows } = await sql`SELECT * FROM users WHERE lower(email) = lower(${email})`;
  return rows[0] ? rowToUser(rows[0]) : undefined;
}

export async function addUser(user: User): Promise<User> {
  await ensureSchema();
  const { rows } = await sql`
    INSERT INTO users (id, name, email, password_hash, role, terms_accepted_at, theory_pass_date, driving_test_datetime, licence_checked_at, licence_checked_by, vision_checked_at, vision_checked_by, home_address, mobile, invite_pending, saved_addresses, created_at)
    VALUES (
      ${user.id}, ${user.name}, ${user.email || null}, ${user.passwordHash ?? null}, ${user.role},
      ${user.termsAcceptedAt ?? null},
      ${user.theoryPassDate ?? null}, ${user.drivingTestDateTime ?? null},
      ${user.licenceCheckedAt ?? null}, ${user.licenceCheckedBy ?? null},
      ${user.visionCheckedAt ?? null}, ${user.visionCheckedBy ?? null},
      ${user.homeAddress ?? null}, ${user.mobile ?? null}, ${Boolean(user.invitePending)}, ${JSON.stringify(user.savedAddresses ?? [])}::jsonb,
      ${user.createdAt}
    )
    ON CONFLICT (email) DO NOTHING
    RETURNING *`;
  // If the email already existed, return the existing record.
  if (!rows[0]) {
    const existing = await findUserByEmail(user.email);
    if (existing) return existing;
    throw new Error("Could not create user.");
  }
  return rowToUser(rows[0]);
}

const USER_COLUMNS: Record<string, string> = {
  name: "name",
  email: "email",
  passwordHash: "password_hash",
  role: "role",
  termsAcceptedAt: "terms_accepted_at",
  theoryPassDate: "theory_pass_date",
  drivingTestDateTime: "driving_test_datetime",
  licenceCheckedAt: "licence_checked_at",
  licenceCheckedBy: "licence_checked_by",
  visionCheckedAt: "vision_checked_at",
  visionCheckedBy: "vision_checked_by",
  homeAddress: "home_address",
  mobile: "mobile",
  invitePending: "invite_pending",
  archivedAt: "archived_at",
  slotAlerts: "slot_alerts",
  savedAddresses: "saved_addresses",
};

export async function updateUser(id: string, patch: Partial<User>): Promise<User | null> {
  await ensureSchema();
  const sets: string[] = [];
  const values: unknown[] = [];
  for (const [key, value] of Object.entries(patch)) {
    // undefined means "not in this patch" — skip it. null is a real
    // value (e.g. clearing a check) and is written as NULL.
    if (value === undefined) continue;
    const column = USER_COLUMNS[key];
    if (!column) continue;
    values.push(key === "savedAddresses" ? JSON.stringify(value) : key === "email" && value === "" ? null : value);
    sets.push(`${column} = $${values.length}${key === "savedAddresses" ? "::jsonb" : ""}`);
  }
  if (sets.length === 0) return getUserById(id) ?? null;
  values.push(id);
  const { rows } = await sql.query(
    `UPDATE users SET ${sets.join(", ")} WHERE id = $${values.length} RETURNING *`,
    values,
  );
  return rows[0] ? rowToUser(rows[0]) : null;
}

export async function deleteUser(id: string): Promise<boolean> {
  await runInTransaction(async (client) => {
    await client.sql`DELETE FROM lessons WHERE pupil_id = ${id} OR instructor_id = ${id}`;
    await client.sql`DELETE FROM messages WHERE from_id = ${id} OR to_id = ${id}`;
    await client.sql`DELETE FROM progress WHERE pupil_id = ${id}`;
    await client.sql`DELETE FROM pupil_prices WHERE pupil_id = ${id}`;
    await client.sql`DELETE FROM hour_credits WHERE pupil_id = ${id}`;
    await client.sql`DELETE FROM time_requests WHERE pupil_id = ${id}`;
    await client.sql`DELETE FROM users WHERE id = ${id}`;
  });
  return true;
}

// --- Lessons -------------------------------------------------------------
export async function getLessons(): Promise<Lesson[]> {
  await ensureSchema();
  const { rows } = await sql`SELECT * FROM lessons ORDER BY date, start_time`;
  return rows.map(rowToLesson);
}

export async function getLessonById(id: string): Promise<Lesson | undefined> {
  await ensureSchema();
  const { rows } = await sql`SELECT * FROM lessons WHERE id = ${id}`;
  return rows[0] ? rowToLesson(rows[0]) : undefined;
}

/** Atomically claim an "I'm outside" alert: succeeds only for a
 * booked lesson with no alert in the last 15 minutes, so double
 * taps / two devices cannot spam the pupil. Returns updated lesson. */
export async function claimOutsideAlert(id: string): Promise<Lesson | undefined> {
  await ensureSchema();
  const { rows } = await sql`
    UPDATE lessons SET outside_alert_sent_at = now()
    WHERE id = ${id} AND status = 'booked'
      AND (outside_alert_sent_at IS NULL OR outside_alert_sent_at < now() - interval '15 minutes')
    RETURNING *`;
  return rows[0] ? rowToLesson(rows[0]) : undefined;
}

export async function findLessonByStripeSessionId(sessionId: string): Promise<Lesson | undefined> {
  await ensureSchema();
  const { rows } = await sql`SELECT * FROM lessons WHERE stripe_session_id = ${sessionId}`;
  return rows[0] ? rowToLesson(rows[0]) : undefined;
}

/** Booked lessons on one date, read inside a transaction (see lib/bookings.ts). */
export async function listBookedLessonsForDateTx(client: DbClient, date: string): Promise<Lesson[]> {
  const { rows } = await client.sql`
    SELECT * FROM lessons WHERE date = ${date} AND status = 'booked' ORDER BY start_time`;
  return rows.map(rowToLesson);
}

/** Lesson lookup by Stripe session inside a transaction. */
export async function findLessonByStripeSessionIdTx(
  client: DbClient,
  sessionId: string,
): Promise<Lesson | undefined> {
  const { rows } = await client.sql`SELECT * FROM lessons WHERE stripe_session_id = ${sessionId}`;
  return rows[0] ? rowToLesson(rows[0]) : undefined;
}

export async function addLesson(lesson: Lesson): Promise<Lesson> {
  await ensureSchema();
  const { rows } = await sql`
    INSERT INTO lessons (id, pupil_id, pupil_name, instructor_id, date, start_time, duration_minutes, pickup, dropoff, status, payment_method, payment_status, price_gbp, notes, stripe_session_id, google_event_id, hours_drawn_minutes, own_car, is_test, created_at)
    VALUES (
      ${lesson.id}, ${lesson.pupilId}, ${lesson.pupilName}, ${lesson.instructorId},
      ${lesson.date}, ${lesson.startTime}, ${lesson.durationMinutes},
      ${lesson.pickup}, ${lesson.dropoff ?? null}, ${lesson.status},
      ${lesson.paymentMethod}, ${lesson.paymentStatus}, ${lesson.priceGbp},
      ${lesson.notes ?? null}, ${lesson.stripeSessionId ?? null}, ${lesson.googleEventId ?? null}, ${lesson.hoursDrawnMinutes ?? 0}, ${lesson.ownCar ?? false}, ${lesson.isTest ?? false}, ${lesson.createdAt}
    )
    ON CONFLICT (id) DO NOTHING
    RETURNING *`;
  if (!rows[0]) {
    const existing = await getLessonById(lesson.id);
    if (existing) return existing;
    throw new Error("Could not create lesson.");
  }
  return rowToLesson(rows[0]);
}

/** Insert inside a transaction. Returns null if the lesson already exists (id or Stripe session). */
export async function insertLessonTx(client: DbClient, lesson: Lesson): Promise<Lesson | null> {
  const { rows } = await client.sql`
    INSERT INTO lessons (id, pupil_id, pupil_name, instructor_id, date, start_time, duration_minutes, pickup, dropoff, status, payment_method, payment_status, price_gbp, notes, stripe_session_id, google_event_id, hours_drawn_minutes, own_car, is_test, created_at)
    VALUES (
      ${lesson.id}, ${lesson.pupilId}, ${lesson.pupilName}, ${lesson.instructorId},
      ${lesson.date}, ${lesson.startTime}, ${lesson.durationMinutes},
      ${lesson.pickup}, ${lesson.dropoff ?? null}, ${lesson.status},
      ${lesson.paymentMethod}, ${lesson.paymentStatus}, ${lesson.priceGbp},
      ${lesson.notes ?? null}, ${lesson.stripeSessionId ?? null}, ${lesson.googleEventId ?? null}, ${lesson.hoursDrawnMinutes ?? 0}, ${lesson.ownCar ?? false}, ${lesson.isTest ?? false}, ${lesson.createdAt}
    )
    ON CONFLICT DO NOTHING
    RETURNING *`;
  return rows[0] ? rowToLesson(rows[0]) : null;
}

const LESSON_COLUMNS: Record<string, string> = {
  pupilId: "pupil_id",
  pupilName: "pupil_name",
  instructorId: "instructor_id",
  date: "date",
  startTime: "start_time",
  durationMinutes: "duration_minutes",
  pickup: "pickup",
  dropoff: "dropoff",
  status: "status",
  paymentMethod: "payment_method",
  paymentStatus: "payment_status",
  priceGbp: "price_gbp",
  notes: "notes",
  stripeSessionId: "stripe_session_id",
  googleEventId: "google_event_id",
  hoursDrawnMinutes: "hours_drawn_minutes",
  ownCar: "own_car",
  isTest: "is_test",
  reminderSentAt: "reminder_sent_at",
};

export async function updateLesson(id: string, patch: Partial<Lesson>): Promise<Lesson | null> {
  await ensureSchema();
  const sets: string[] = [];
  const values: unknown[] = [];
  for (const [key, value] of Object.entries(patch)) {
    if (value === undefined) continue;
    const column = LESSON_COLUMNS[key];
    if (!column) continue;
    values.push(value);
    sets.push(`${column} = $${values.length}`);
  }
  if (sets.length === 0) return getLessonById(id);
  values.push(id);
  const { rows } = await sql.query(
    `UPDATE lessons SET ${sets.join(", ")} WHERE id = $${values.length} RETURNING *`,
    values,
  );
  return rows[0] ? rowToLesson(rows[0]) : null;
}

// --- Time requests -------------------------------------------------------
export async function getTimeRequests(): Promise<TimeRequest[]> {
  await ensureSchema();
  const { rows } = await sql`SELECT * FROM time_requests ORDER BY created_at`;
  return rows.map(rowToTimeRequest);
}

export async function addTimeRequest(r: TimeRequest): Promise<TimeRequest> {
  await ensureSchema();
  const { rows } = await sql`
    INSERT INTO time_requests (id, pupil_id, pupil_name, date, preferred_time, duration_minutes, pickup, dropoff, note, status, created_at)
    VALUES (
      ${r.id}, ${r.pupilId}, ${r.pupilName}, ${r.date}, ${r.preferredTime ?? null},
      ${r.durationMinutes}, ${r.pickup}, ${r.dropoff}, ${r.note ?? null}, ${r.status}, ${r.createdAt}
    )
    ON CONFLICT (id) DO NOTHING
    RETURNING *`;
  if (!rows[0]) return r;
  return rowToTimeRequest(rows[0]);
}

// --- Messages ------------------------------------------------------------
export async function getMessages(): Promise<Message[]> {
  await ensureSchema();
  const { rows } = await sql`SELECT * FROM messages ORDER BY created_at`;
  return rows.map(rowToMessage);
}

export async function addMessage(message: Message): Promise<Message> {
  await ensureSchema();
  const { rows } = await sql`
    INSERT INTO messages (id, thread_id, from_id, from_name, to_id, body, created_at, read_at)
    VALUES (${message.id}, ${message.threadId}, ${message.fromId}, ${message.fromName}, ${message.toId}, ${message.body}, ${message.createdAt}, ${message.readAt ?? null})
    ON CONFLICT (id) DO NOTHING
    RETURNING *`;
  if (!rows[0]) return message;
  return rowToMessage(rows[0]);
}

/** One pupil↔instructor thread, oldest first. */
export async function getThreadMessages(threadId: string): Promise<Message[]> {
  await ensureSchema();
  const { rows } = await sql`
    SELECT * FROM messages WHERE thread_id = ${threadId} ORDER BY created_at`;
  return rows.map(rowToMessage);
}

/** Mark everything the other party sent in this thread as read by
 * readerId (called when they open the thread, and when they reply
 * from it). Only messages addressed to the reader are touched, so
 * the reader's own sent messages keep their read state until the
 * other party opens the thread. Returns the ids that were unread
 * until now, so the page can highlight what is new. */
export async function markThreadRead(threadId: string, readerId: string): Promise<string[]> {
  await ensureSchema();
  const { rows } = await sql`
    UPDATE messages SET read_at = now()
    WHERE thread_id = ${threadId} AND to_id = ${readerId} AND read_at IS NULL
    RETURNING id`;
  return rows.map((r) => String(r.id));
}

/** Unread counts for one user: total for the menu badge, plus a
 * per-pupil breakdown (keyed by pupil id, from the thread id) for
 * the instructor's pupil picker. A pupil only ever has their own
 * thread, so their breakdown has at most one entry. */
export async function getUnreadMessageCounts(
  userId: string,
): Promise<{ total: number; byPupil: Record<string, number> }> {
  await ensureSchema();
  const { rows } = await sql`
    SELECT thread_id, COUNT(*)::int AS n FROM messages
    WHERE to_id = ${userId} AND read_at IS NULL
    GROUP BY thread_id`;
  const byPupil: Record<string, number> = {};
  let total = 0;
  for (const r of rows) {
    const pupilId = String(r.thread_id).split("__")[0];
    const n = Number(r.n) || 0;
    byPupil[pupilId] = (byPupil[pupilId] || 0) + n;
    total += n;
  }
  return { total, byPupil };
}

// --- Per-pupil custom prices ---------------------------------------------
export async function getPupilPrices(pupilId: string): Promise<Record<number, number>> {
  await ensureSchema();
  const { rows } = await sql`SELECT duration_minutes, price_gbp FROM pupil_prices WHERE pupil_id = ${pupilId}`;
  const out: Record<number, number> = {};
  for (const r of rows) out[Number(r.duration_minutes)] = Number(r.price_gbp);
  return out;
}

export async function setPupilPriceDb(
  pupilId: string,
  durationMinutes: number,
  priceGbp: number | null,
): Promise<void> {
  await ensureSchema();
  if (priceGbp === null) {
    await sql`DELETE FROM pupil_prices WHERE pupil_id = ${pupilId} AND duration_minutes = ${durationMinutes}`;
  } else {
    await sql`
      INSERT INTO pupil_prices (pupil_id, duration_minutes, price_gbp)
      VALUES (${pupilId}, ${durationMinutes}, ${priceGbp})
      ON CONFLICT (pupil_id, duration_minutes) DO UPDATE SET price_gbp = EXCLUDED.price_gbp`;
  }
}

// --- Progress ------------------------------------------------------------
// Flat list of every topic name, in section order (was the old
// placeholder progressTopics; kept so nothing importing it breaks).
export const progressTopics: string[] = PROGRESS_SECTIONS.flatMap((s) =>
  s.topics.map((t) => t.name),
);

/** All progress rows for one pupil (one row per topic, 34 rows once seeded). */
export async function getProgress(pupilId: string): Promise<ProgressItem[]> {
  await ensureSchema();
  const { rows } = await sql`SELECT * FROM progress WHERE pupil_id = ${pupilId}`;
  return rows.map(rowToProgress);
}

/** Set one topic's level for a pupil (creates the row if it does not exist yet). */
export async function setProgressLevel(
  pupilId: string,
  topicKey: string,
  level: number,
  note?: string,
): Promise<ProgressItem> {
  await ensureSchema();
  const { rows } = await sql`
    INSERT INTO progress (pupil_id, topic_key, level, note, updated_at)
    VALUES (${pupilId}, ${topicKey}, ${level}, ${note ?? null}, now())
    ON CONFLICT (pupil_id, topic_key) DO UPDATE
      SET level = EXCLUDED.level, note = EXCLUDED.note, updated_at = now()
    RETURNING *`;
  return rowToProgress(rows[0]);
}

import type { InstructorStatus } from "./types";

// --- Site settings -------------------------------------------------------
// Small key/value settings, e.g. Mark's instructor qualification.
// Stored in Postgres so the value survives deploys and is the same
// for every pupil who loads the site.

/** Mark's current qualification. Defaults to "free" (no trainee
 * licence, lessons free while training) when nothing has been
 * saved yet, or when the stored value is not recognised. */
export async function getInstructorStatus(): Promise<InstructorStatus> {
  await ensureSchema();
  const { rows } = await sql`SELECT value FROM site_settings WHERE key = 'instructor_status'`;
  const value = rows[0]?.value as string | undefined;
  if (value === "trainee" || value === "adi") return value;
  return "free";
}

export async function setInstructorStatus(status: InstructorStatus): Promise<InstructorStatus> {
  await ensureSchema();
  await sql`
    INSERT INTO site_settings (key, value, updated_at)
    VALUES ('instructor_status', ${status}, now())
    ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`;
  return status;
}

// --- Standard lesson prices ------------------------------------------------
// Mark can adjust the standard prices in Settings once he is a
// trainee or qualified (while lessons are free the section is
// hidden and every price is £0 anyway — see lib/pricing.ts).
// Stored in site_settings as price_60 / price_90 / price_120;
// anything missing or unreadable falls back to the defaults Mark
// set on 2026-12-09 (£40 / £60 / £80).

export const DEFAULT_STANDARD_PRICES: Record<number, number> = {
  60: 40,
  90: 60,
  120: 80,
};

export async function getStandardPrices(): Promise<Record<number, number>> {
  await ensureSchema();
  const { rows } = await sql`
    SELECT key, value FROM site_settings
    WHERE key IN ('price_60', 'price_90', 'price_120')`;
  const out: Record<number, number> = { ...DEFAULT_STANDARD_PRICES };
  for (const r of rows) {
    const duration = Number(String(r.key).replace("price_", ""));
    const value = Number(r.value);
    if (duration in out && Number.isFinite(value) && value >= 0) {
      out[duration] = Math.round(value);
    }
  }
  return out;
}

export async function setStandardPrices(
  prices: Partial<Record<number, number>>,
): Promise<Record<number, number>> {
  await ensureSchema();
  for (const duration of [60, 90, 120]) {
    const value = prices[duration];
    if (value === undefined) continue;
    await sql`
      INSERT INTO site_settings (key, value, updated_at)
      VALUES (${`price_${duration}`}, ${String(Math.round(value))}, now())
      ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`;
  }
  return getStandardPrices();
}


// --- Automatic welcome message -------------------------------------------
// Sent once, through site Messages, when a new pupil signs up
// (email or Google). Stored in site_settings as welcome_message so
// Mark can edit it in Settings; {firstName} is replaced with the
// pupil's first name. Saving it blank disables the welcome message.
// Existing pupils are never backfilled — this only runs at signup.
export const DEFAULT_WELCOME_MESSAGE = `Hi {firstName}, welcome aboard — thanks for signing up. 😊

Quick guide to getting started: add a free block of 10 hours on the My hours page, then book 1-hour, 1.5-hour or 2-hour lessons against it. The site only shows times that fit around my coach shifts, and you can set your pick-up and drop-off addresses when you book. Any hours you bank stay yours even after I qualify and charging starts.

As it says on the site, I'm training to become a fully qualified instructor and don't currently hold a DVSA trainee licence, so lessons are free while I build experience. You'll need your provisional licence, and because I'm not currently insured as a driving instructor, either your own temporary learner cover for my car (with proof before we set off — check the insurer's conditions for the car first) or your own car that's taxed, MOT'd, insured for you as a learner with me supervising, roadworthy and fitted with L plates.

Tip: add the site to your phone's home screen and turn on notifications, then switch on "Alert me when slots open up" — you'll be first to hear if a cancellation frees a slot.

Any questions, just message me here. Looking forward to getting you out on the road!

— Mark`;

export async function getWelcomeMessage(): Promise<string> {
  await ensureSchema();
  const { rows } = await sql`SELECT value FROM site_settings WHERE key = 'welcome_message'`;
  // No row yet = never edited, use the default. A stored blank
  // string is deliberate: Mark has switched the welcome off.
  return rows[0] ? String(rows[0].value) : DEFAULT_WELCOME_MESSAGE;
}

export async function setWelcomeMessage(message: string): Promise<string> {
  await ensureSchema();
  await sql`
    INSERT INTO site_settings (key, value, updated_at)
    VALUES ('welcome_message', ${message}, now())
    ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`;
  return message;
}

/** Insert the welcome message into a new pupil's Messages thread.
 * The deterministic id (welcome-<pupilId>) plus ON CONFLICT DO
 * NOTHING in addMessage means it can only ever land once per pupil,
 * even if signup is retried. Best-effort: callers catch failures so
 * it never blocks signup. */
export async function sendWelcomeMessage(pupil: { id: string; name: string }): Promise<void> {
  const template = await getWelcomeMessage();
  if (!template.trim()) return; // blank = disabled
  const firstName = (pupil.name || "").trim().split(/\s+/)[0] || "there";
  const body = template.replaceAll("{firstName}", firstName);
  const instructor = await getUserById("instructor-1");
  await addMessage({
    id: `welcome-${pupil.id}`,
    threadId: `${pupil.id}__instructor-1`,
    fromId: "instructor-1",
    fromName: instructor?.name || "Mark",
    toId: pupil.id,
    body,
    createdAt: new Date().toISOString(),
  });
}

// --- Tuition car details (for temporary learner insurance) --------
// Shown only to signed-in pupils/instructor via /api/car-details —
// never through the public /api/settings. Stored as JSON in
// site_settings so Mark can edit it in Settings without a deploy.
export interface CarDetails {
  makeModel: string; colour: string; year: string; transmission: string;
  registration: string; modifications: string; supervisor: string;
}
export const DEFAULT_CAR_DETAILS: CarDetails = {
  makeModel: "VW Golf GTI", colour: "Black", year: "2007",
  transmission: "Manual", registration: "EN56WXA",
  modifications: "Ramair induction kit; dual controls fitted. No other modifications.",
  supervisor: "Mark Trist — full UK driving licence held for 3+ years, aged over 25.",
};
export async function getCarDetails(): Promise<CarDetails> {
  await ensureSchema();
  const { rows } = await sql`SELECT value FROM site_settings WHERE key = 'car_details'`;
  if (!rows[0]) return { ...DEFAULT_CAR_DETAILS };
  try {
    const parsed = JSON.parse(String(rows[0].value)) as Partial<CarDetails>;
    return { ...DEFAULT_CAR_DETAILS, ...parsed };
  } catch { return { ...DEFAULT_CAR_DETAILS }; }
}
export async function setCarDetails(details: CarDetails): Promise<CarDetails> {
  await ensureSchema();
  await sql`
    INSERT INTO site_settings (key, value, updated_at)
    VALUES ('car_details', ${JSON.stringify(details)}, now())
    ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`;
  return details;
}

// --- Pupil hours (blocks of lessons) ---------------------------------------
// A pupil can buy a block of 10 lessons — 10 hours at 10% off the
// hourly rate — without booking anything. The hours sit in this
// ledger as a balance ("hours still to take"); booking a lesson
// paid from the block draws minutes, cancelling refunds them.
// See HourCredit in lib/types.ts.

function rowToHourCredit(r: Record<string, unknown>): HourCredit {
  return {
    id: String(r.id),
    pupilId: String(r.pupil_id),
    minutes: Number(r.minutes),
    amountGbp: Number(r.amount_gbp),
    kind: r.kind as HourCredit["kind"],
    lessonId: (r.lesson_id as string) || undefined,
    stripeSessionId: (r.stripe_session_id as string) || undefined,
    note: (r.note as string) || undefined,
    createdAt: toIso(r.created_at) || new Date().toISOString(),
  };
}

/** Hours still to take, in minutes: the sum of the pupil's ledger. */
export async function getHoursBalanceMinutes(pupilId: string): Promise<number> {
  await ensureSchema();
  const { rows } = await sql`
    SELECT COALESCE(SUM(minutes), 0) AS balance
    FROM hour_credits WHERE pupil_id = ${pupilId}`;
  return Number(rows[0]?.balance ?? 0);
}

/** Balance read inside a transaction (booking draw check). */
export async function getHoursBalanceMinutesTx(client: DbClient, pupilId: string): Promise<number> {
  const { rows } = await client.sql`
    SELECT COALESCE(SUM(minutes), 0) AS balance
    FROM hour_credits WHERE pupil_id = ${pupilId}`;
  return Number(rows[0]?.balance ?? 0);
}

/** Total money the pupil has paid for blocks (for "total paid"). */
export async function getBlockPaidGbp(pupilId: string): Promise<number> {
  await ensureSchema();
  const { rows } = await sql`
    SELECT COALESCE(SUM(amount_gbp), 0) AS total
    FROM hour_credits WHERE pupil_id = ${pupilId} AND kind = 'block-purchase'`;
  return Number(rows[0]?.total ?? 0);
}

export async function listHourCredits(pupilId: string): Promise<HourCredit[]> {
  await ensureSchema();
  const { rows } = await sql`
    SELECT * FROM hour_credits WHERE pupil_id = ${pupilId}
    ORDER BY created_at DESC`;
  return rows.map(rowToHourCredit);
}

/** Add one ledger entry. Idempotent on Stripe session: a retried
 * webhook for the same Checkout session credits the hours once. */
export async function addHourCredit(entry: HourCredit): Promise<HourCredit> {
  await ensureSchema();
  const { rows } = await sql`
    INSERT INTO hour_credits (id, pupil_id, minutes, amount_gbp, kind, lesson_id, stripe_session_id, note, created_at)
    VALUES (
      ${entry.id}, ${entry.pupilId}, ${entry.minutes}, ${entry.amountGbp},
      ${entry.kind}, ${entry.lessonId ?? null}, ${entry.stripeSessionId ?? null},
      ${entry.note ?? null}, ${entry.createdAt}
    )
    ON CONFLICT DO NOTHING
    RETURNING *`;
  if (rows[0]) return rowToHourCredit(rows[0]);
  // Already recorded (same id or Stripe session) — return it.
  if (entry.stripeSessionId) {
    const existing = await sql`
      SELECT * FROM hour_credits WHERE stripe_session_id = ${entry.stripeSessionId}`;
    if (existing.rows[0]) return rowToHourCredit(existing.rows[0]);
  }
  return entry;
}

/** Ledger insert inside a transaction (booking draw / refund). */
export async function insertHourCreditTx(client: DbClient, entry: HourCredit): Promise<void> {
  await client.sql`
    INSERT INTO hour_credits (id, pupil_id, minutes, amount_gbp, kind, lesson_id, stripe_session_id, note, created_at)
    VALUES (
      ${entry.id}, ${entry.pupilId}, ${entry.minutes}, ${entry.amountGbp},
      ${entry.kind}, ${entry.lessonId ?? null}, ${entry.stripeSessionId ?? null},
      ${entry.note ?? null}, ${entry.createdAt}
    )
    ON CONFLICT DO NOTHING`;
}

// --- Blocked-out time (holiday, appointments) ------------------------

function rowToBlockedTime(row: Record<string, unknown>): BlockedTime {
  return {
    id: String(row.id),
    dateFrom: String(row.date_from),
    dateTo: String(row.date_to),
    startTime: row.start_time ? String(row.start_time) : undefined,
    endTime: row.end_time ? String(row.end_time) : undefined,
    note: row.note ? String(row.note) : undefined,
    createdAt: new Date(row.created_at as string).toISOString(),
  };
}

export async function getBlockedTimes(): Promise<BlockedTime[]> {
  await ensureSchema();
  const { rows } = await sql`
    SELECT * FROM blocked_times ORDER BY date_from, start_time NULLS FIRST`;
  return rows.map(rowToBlockedTime);
}

export async function addBlockedTime(block: BlockedTime): Promise<BlockedTime> {
  await ensureSchema();
  await sql`
    INSERT INTO blocked_times (id, date_from, date_to, start_time, end_time, note, created_at)
    VALUES (
      ${block.id}, ${block.dateFrom}, ${block.dateTo},
      ${block.startTime ?? null}, ${block.endTime ?? null},
      ${block.note ?? null}, ${block.createdAt}
    )`;
  return block;
}

export async function deleteBlockedTime(id: string): Promise<boolean> {
  await ensureSchema();
  const { rowCount } = await sql`DELETE FROM blocked_times WHERE id = ${id}`;
  return (rowCount ?? 0) > 0;
}

// --- Open rest days (Dec 2026) ---------------------------------------
// Days Mark has marked open for lessons. A day with no Connecteam
// shift is blocked unless it is listed here (see
// lib/availability.ts dayInfoForDate).

export async function getOpenDays(): Promise<OpenDay[]> {
  await ensureSchema();
  const { rows } = await sql`SELECT * FROM open_days ORDER BY date`;
  return rows.map((row) => ({
    date: String(row.date),
    note: row.note ? String(row.note) : undefined,
    createdAt: new Date(row.created_at as string).toISOString(),
  }));
}

export async function addOpenDay(date: string, note?: string): Promise<boolean> {
  await ensureSchema();
  const { rowCount } = await sql`
    INSERT INTO open_days (date, note) VALUES (${date}, ${note ?? null})
    ON CONFLICT (date) DO NOTHING`;
  return (rowCount ?? 0) > 0;
}

export async function deleteOpenDay(date: string): Promise<boolean> {
  await ensureSchema();
  const { rowCount } = await sql`DELETE FROM open_days WHERE date = ${date}`;
  return (rowCount ?? 0) > 0;
}
