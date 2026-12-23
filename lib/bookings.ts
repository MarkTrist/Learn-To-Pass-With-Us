import {
  findLessonByStripeSessionId,
  findLessonByStripeSessionIdTx,
  getBlockedTimes,
  getLessons,
  getOpenDays,
  getHoursBalanceMinutesTx,
  getUserById,
  insertHourCreditTx,
  insertLessonTx,
  listBookedLessonsForDateTx,
  updateLesson,
} from "./data";
import { runInTransaction } from "./db";
import { blocksForDate, checkSlot, dayInfoForDate, getWorkShifts, prepareTravelMinutes, shiftsForDate, toMinutes } from "./availability";
import { createBookedLessonEvent, isBookedLessonsConfigured } from "./google-calendar";
import { getInstructorStatus } from "./data";
import { getPriceGbp, getRemainderPriceGbp } from "./pricing";
import type { Lesson } from "./types";
import { sendLessonEmails } from "./email";
import { sendLessonPush } from "./push";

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
  /** "block" uses the pupil's banked hours first (see HourCredit).
   * If the balance covers only part of the lesson, the rest is a
   * paid remainder (split lesson) — see remainderPayment. */
  paymentMethod?: "stripe" | "cash" | "free" | "block";
  /** How the uncovered remainder of a split lesson is paid.
   * Defaults to cash. Ignored when hours cover the whole lesson
   * or lessons are free. */
  remainderPayment?: "cash" | "stripe";
  /** Remainder amount already charged by Stripe (webhook only),
   * so the lesson records what was actually paid even if the
   * balance moved between checkout and webhook. */
  paidRemainderGbp?: number;
  /** Lesson in the pupil's own car. */
  ownCar?: boolean;
  /** Practical-test booking: 3 hours blocked from 1 hour before
   * the test, charged as 2.5 hours (Mark, 2026-12-13). Date and
   * startTime are the start of the 3-hour block. */
  isTest?: boolean;
  pupilId?: string;
  /** Stripe Checkout session id, when the lesson was paid by card. */
  stripeSessionId?: string;
}

export async function createBookedLesson(
  input: BookingInput,
): Promise<{ lesson: Lesson } | { error: string; status: number }> {
  const { date, startTime, pickup, dropoff, stripeSessionId } = input;
  if (!date || !startTime || !pickup || !dropoff) {
    return { error: "Date, start time, pickup address and drop-off address are all required.", status: 400 };
  }
  const isTest = Boolean(input.isTest);
  const duration = isTest ? 180 : [60, 90, 120].includes(Number(input.durationMinutes)) ? Number(input.durationMinutes) : 60;
  // Charged minutes: a test blocks 3 hours but is charged as 2.5.
  const chargeMinutes = isTest ? 150 : duration;
  // Bookings belong to a real pupil — the book page sends the
  // signed-in pupil's id. There is no anonymous fallback: every
  // booking used to be created for the demo pupil ("pupil-1").
  const pupil = input.pupilId;
  if (!pupil) {
    return { error: "Please log in as a pupil to book a lesson.", status: 401 };
  }
  // FREE LESSONS: while the instructor status is "free", no payment
  // is taken at all — the lesson is created with price £0, whatever
  // payment method the request asked for. A card payment is never
  // started for a free lesson (the Stripe checkout route refuses
  // it too). The one exception is "block": pupils add a free block
  // of 10 lessons to their hours while lessons are free, and
  // booking against those hours draws from the balance as usual.
  const isFree = (await getInstructorStatus()) === "free";
  const paymentMethod = isFree
    ? input.paymentMethod === "block"
      ? "block"
      : "free"
    : input.paymentMethod === "free"
      ? "cash"
      : input.paymentMethod;

  // Idempotency for Stripe: if this Checkout session already made
  // a lesson (e.g. Stripe retried the webhook), return it instead
  // of creating a second one. If that lesson never got its
  // booked-lessons calendar event (e.g. the write failed the first
  // time), try again now — best-effort, never a failed booking.
  if (stripeSessionId) {
    const existing = await findLessonByStripeSessionId(stripeSessionId);
    if (existing) {
      const synced = await syncLessonToCalendar(existing);
      return { lesson: synced ?? existing };
    }
  }

  const pupilUser = await getUserById(pupil);
  if (!pupilUser || pupilUser.role !== "pupil") {
    return { error: "Please log in as a pupil to book a lesson.", status: 401 };
  }
  // Booking against banked hours: hours are used first, up to the
  // whole lesson. If the balance covers only part of it, the rest
  // is a paid remainder (split lesson) — e.g. 1 banked hour left,
  // 2-hour lesson, qualified: 1hr from the block, 1hr to pay.
  // While lessons are free the remainder is free too. The exact
  // draw is worked out inside the transaction below, under the
  // per-pupil lock, from the balance at that moment.
  const payFromBlock = paymentMethod === "block";
  const fullPriceGbp = payFromBlock ? 0 : isTest ? await getRemainderPriceGbp(pupil, chargeMinutes) : await getPriceGbp(pupil, duration);

  // Work shifts for the day are read BEFORE the transaction, so the
  // advisory lock below is not held during a Google Calendar call.
  // Fail safe: if the Connecteam calendar cannot be read, refuse
  // rather than guess whether the day is open (2026-12-23 rule —
  // a day with nothing in Connecteam is blocked). Blocked-out
  // time and Mark's open rest days likewise.
  let rotaEntries;
  try {
    rotaEntries = await getWorkShifts(date, date);
  } catch {
    return {
      error: "Availability could not be checked just now — please try again in a moment.",
      status: 503,
    };
  }
  const dayShifts = shiftsForDate(date, rotaEntries);
  const dayBookable = dayInfoForDate(
    date, rotaEntries, new Set((await getOpenDays()).map((o) => o.date)),
  ).bookable;
  const dayBlocks = blocksForDate(date, await getBlockedTimes());
  // Live travel times are fetched BEFORE the transaction too, so
  // the advisory lock is never held during a Google Routes call.
  // Pairs are worked out from the day's lessons as they stand now;
  // a lesson booked in the meantime falls back to the estimator
  // for its pair inside checkSlot (see lib/travel.ts).
  const travelMinutes = await prepareTravelMinutes(
    { pickup, dropoff, pupilId: pupil },
    (await getLessons()).filter((l) => l.date === date),
  );

  const result = await runInTransaction(async (client) => {
    // Serialise bookings for this date: while this transaction
    // runs, no other booking for the same date can check or insert.
    await client.sql`SELECT pg_advisory_xact_lock(hashtext(${date}))`;
    // Paying from a block also serialises on the pupil, so two
    // bookings on different dates cannot both draw the same hours.
    let hoursDrawn = 0;
    if (payFromBlock) {
      await client.sql`SELECT pg_advisory_xact_lock(hashtext(${`hours:${pupil}`}))`;
      const balance = await getHoursBalanceMinutesTx(client, pupil);
      if (balance <= 0) {
        return {
          error: "No hours left to use — add or buy a block of 10 lessons, or pay for this lesson instead.",
          status: 409,
        };
      }
      hoursDrawn = Math.min(balance, chargeMinutes);
    }
    const remainderMinutes = payFromBlock ? chargeMinutes - hoursDrawn : 0;
    const priceGbp = payFromBlock
      ? input.paidRemainderGbp !== undefined
        ? input.paidRemainderGbp
        : await getRemainderPriceGbp(pupil, remainderMinutes)
      : fullPriceGbp;
    const remainderByCard = payFromBlock && remainderMinutes > 0 && input.remainderPayment === "stripe";

    // Re-check the slot against the full availability rules
    // (teaching hours, 1hr work buffer, flat 30-min gap, max
    // 30-min travel), using the lessons read inside this
    // transaction — so the check sees any booking that committed
    // just before this one.
    const dayLessons = await listBookedLessonsForDateTx(client, date);
    const check = checkSlot(toMinutes(startTime), duration, dayLessons, dayShifts, {
      durationMinutes: duration,
      pickup,
      dropoff,
      pupilId: pupil,
      allowOutsideTeachingHours: isTest,
      travelMinutes,
      dayBookable,
    }, dayBlocks);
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
      paymentMethod: payFromBlock ? "block" : paymentMethod === "cash" ? "cash" : paymentMethod === "free" ? "free" : "stripe",
      paymentStatus: payFromBlock
        ? remainderMinutes === 0 || priceGbp === 0
          ? isFree
            ? "free"
            : "paid"
          : remainderByCard
            ? "paid"
            : "cash-due"
        : paymentMethod === "cash"
          ? "cash-due"
          : paymentMethod === "free"
            ? "free"
            : "paid",
      priceGbp,
      hoursDrawnMinutes: hoursDrawn,
      ownCar: Boolean(input.ownCar),
      isTest,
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
    // Draw the covered minutes from the pupil's banked hours, in
    // the same transaction — the balance was read above under the
    // per-pupil lock, so it cannot go negative.
    if (payFromBlock && hoursDrawn > 0) {
      await insertHourCreditTx(client, {
        id: `hours-${Date.now()}-${inserted.id}`,
        pupilId: pupil,
        minutes: -hoursDrawn,
        amountGbp: 0,
        kind: "lesson",
        lessonId: inserted.id,
        createdAt: new Date().toISOString(),
      });
    }
    return { lesson: inserted };
  });

  if ("error" in result) return result;

  // AFTER the transaction commits: write the lesson to the
  // booked-lessons Google Calendar (best-effort — a failed write
  // is logged, never a failed booking). The Stripe webhook uses
  // this same function, so paid lessons get calendar events too.
  const synced = await syncLessonToCalendar(result.lesson);
  const lesson = synced ?? result.lesson;
  // Confirmation emails (pupil + instructor), best-effort.
  await sendLessonEmails("booked", lesson).catch(() => undefined);
  await sendLessonPush("booked", lesson).catch(() => undefined);
  return { lesson };
}

/**
 * Best-effort: create the booked-lessons calendar event for a
 * lesson and store the Google event id on it. Returns the lesson
 * with googleEventId set, or null when nothing was written (live
 * calendar not configured, or the write failed — logged, never
 * thrown, so a booking is never lost to a calendar problem).
 */
export async function syncLessonToCalendar(lesson: Lesson): Promise<Lesson | null> {
  if (lesson.googleEventId || !isBookedLessonsConfigured()) return null;
  try {
    const eventId = await createBookedLessonEvent(lesson);
    const updated = await updateLesson(lesson.id, { googleEventId: eventId });
    return updated ?? { ...lesson, googleEventId: eventId };
  } catch (err) {
    console.warn(
      `[bookings] Could not write lesson ${lesson.id} to the booked-lessons calendar (booking itself is unaffected):`,
      err instanceof Error ? err.message : err,
    );
    return null;
  }
}
