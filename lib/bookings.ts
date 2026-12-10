import {
  findLessonByStripeSessionId,
  findLessonByStripeSessionIdTx,
  getUserById,
  insertLessonTx,
  listBookedLessonsForDateTx,
} from "./data";
import { runInTransaction } from "./db";
import { checkSlot, getWorkShifts, shiftsForDate, toMinutes } from "./availability";
import { getPriceGbp } from "./pricing";
import type { Lesson } from "./types";

/**
 * Shared lesson-creation logic — used by POST /api/bookings (cash
 * and card bookings made directly) AND by the Stripe webhook
 * (POST /api/stripe/webhook), so a paid lesson is created by exactly
 * the same rules in both places.
 *
 * ATOMIC BOOKING: the availability re-check and the lesson insert
 * happen inside ONE database transaction. Two pupils booking the
 * same slot at the same moment can no longer both pass the check:
 * the transaction takes an advisory lock for the lesson's date
 * (pg_advisory_xact_lock, released automatically on COMMIT /
 * ROLLBACK), so bookings for the same date are serialised, and the
 * slot is re-checked against the lessons read inside the
 * transaction — the check and the insert see exactly the same data.
 * If the slot is no longer free, nothing is inserted and the same
 * 409-style error today's code returns is returned instead.
 * The lesson is also never created twice for the same Stripe
 * Checkout session (stripe_session_id is UNIQUE; the insert is
 * ON CONFLICT DO NOTHING and a concurrent duplicate is returned).
 */
export interface BookingInput {
  date?: string;
  startTime?: string;
  durationMinutes?: number;
  pickup?: string;
  dropoff?: string;
  paymentMethod?: "stripe" | "cash";
  pupilId?: string;
  /** Stripe Checkout session id, when the lesson was paid by card. */
  stripeSessionId?: string;
}

export async function createBookedLesson(
  input: BookingInput,
): Promise<{ lesson: Lesson } | { error: string; status: number }> {
  const { date, startTime, pickup, dropoff, paymentMethod, stripeSessionId } = input;
  if (!date || !startTime || !pickup || !dropoff) {
    return { error: "Date, start time, pickup address and drop-off address are all required.", status: 400 };
  }
  const duration = [60, 90, 120].includes(Number(input.durationMinutes)) ? Number(input.durationMinutes) : 60;
  const pupil = input.pupilId || "pupil-1";

  // Idempotency for Stripe: if this Checkout session already made
  // a lesson (e.g. Stripe retried the webhook), return it instead
  // of creating a second one.
  if (stripeSessionId) {
    const existing = await findLessonByStripeSessionId(stripeSessionId);
    if (existing) return { lesson: existing };
  }

  const pupilUser = await getUserById(pupil);
  const priceGbp = await getPriceGbp(pupil, duration);

  return runInTransaction(async (client) => {
    // Serialise bookings for this date: while this transaction
    // runs, no other booking for the same date can check or insert.
    await client.sql`SELECT pg_advisory_xact_lock(hashtext(${date}))`;

    // Re-check the slot against the full availability rules
    // (teaching hours, 1hr work buffer, flat 30-min gap, max
    // 30-min travel), using the lessons read inside this
    // transaction — so the check sees any booking that committed
    // just before this one.
    const dayLessons = await listBookedLessonsForDateTx(client, date);
    const dayShifts = shiftsForDate(date, getWorkShifts());
    const check = checkSlot(toMinutes(startTime), duration, dayLessons, dayShifts, {
      durationMinutes: duration,
      pickup,
      dropoff,
      pupilId: pupil,
    });
    if (!check.available) {
      return {
        error: check.reason ? `That slot is not available: ${check.reason}.` : "That slot is not available.",
        status: 409,
      };
    }

    const lesson: Lesson = {
      id: `lesson-${Date.now()}`,
      pupilId: pupil,
      pupilName: pupilUser?.name || "Demo Pupil",
      instructorId: "instructor-1",
      date,
      startTime,
      durationMinutes: duration,
      pickup,
      dropoff,
      status: "booked",
      paymentMethod: paymentMethod === "cash" ? "cash" : "stripe",
      paymentStatus: paymentMethod === "cash" ? "cash-due" : "paid",
      priceGbp,
      stripeSessionId: stripeSessionId || undefined,
      createdAt: new Date().toISOString(),
    };
    const inserted = await insertLessonTx(client, lesson);
    if (!inserted) {
      // A lesson for this Stripe session was created concurrently
      // (the idempotency check above raced with another request).
      // Return that lesson instead of creating a duplicate.
      if (stripeSessionId) {
        const existing = await findLessonByStripeSessionIdTx(client, stripeSessionId);
        if (existing) return { lesson: existing };
      }
      return { error: "That slot is not available.", status: 409 };
    }
    // Production: also create the event on BOOKED_LESSONS_CALENDAR_ID
    // via the Google Calendar API here (see README).
    return { lesson: inserted };
  });
}
