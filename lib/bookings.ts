import { addLesson, lessons, users } from "./data";
import { getAvailability } from "./availability";
import { getPriceGbp } from "./pricing";
import type { Lesson } from "./types";

/**
 * Shared lesson-creation logic — used by POST /api/bookings (cash
 * and card bookings made directly) AND by the Stripe webhook
 * (POST /api/stripe/webhook), so a paid lesson is created by exactly
 * the same rules in both places.
 *
 * It re-checks the slot against the full availability rules
 * (teaching hours, 1hr work buffer, flat 30-min gap, max 30-min
 * travel) before saving anything, and refuses to create a duplicate
 * lesson for the same Stripe Checkout session.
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

export function createBookedLesson(
  input: BookingInput,
): { lesson: Lesson } | { error: string; status: number } {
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
    const existing = lessons.find((l) => l.stripeSessionId === stripeSessionId);
    if (existing) return { lesson: existing };
  }

  // Re-check the slot against the full availability rules.
  const slots = getAvailability(14, { durationMinutes: duration, pickup, dropoff, pupilId: pupil });
  const slot = slots.find((s) => s.date === date && s.startTime === startTime);
  if (!slot || !slot.available) {
    return {
      error: slot?.reason ? `That slot is not available: ${slot.reason}.` : "That slot is not available.",
      status: 409,
    };
  }

  const pupilUser = users.find((u) => u.id === pupil);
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
    priceGbp: getPriceGbp(pupil, duration),
    stripeSessionId: stripeSessionId || undefined,
    createdAt: new Date().toISOString(),
  };
  addLesson(lesson);
  // Production: also create the event on BOOKED_LESSONS_CALENDAR_ID
  // via the Google Calendar API here (see README).
  return { lesson };
}
