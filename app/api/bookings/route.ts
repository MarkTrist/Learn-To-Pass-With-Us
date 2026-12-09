import { NextResponse } from "next/server";
import { addLesson, lessons, updateLesson } from "../../../lib/data";
import { getAvailability } from "../../../lib/availability";
import { getPriceGbp } from "../../../lib/pricing";
import type { Lesson } from "../../../lib/types";

/** GET /api/bookings — list booked lessons (demo: all lessons). */
export async function GET() {
  return NextResponse.json({ lessons: lessons.filter((l) => l.status === "booked") });
}

/**
 * POST /api/bookings — book a lesson.
 * Body: { date, startTime, durationMinutes, pickup, dropoff,
 *         paymentMethod, pupilId? }
 * Pickup AND drop-off addresses are both required. Price is worked
 * out server-side from the standard prices (£40 / £60 / £80) or the
 * pupil's custom price, if the instructor set one.
 */
export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));
  const { date, startTime, durationMinutes, pickup, dropoff, paymentMethod, pupilId } = body as {
    date?: string; startTime?: string; durationMinutes?: number;
    pickup?: string; dropoff?: string; paymentMethod?: "stripe" | "cash"; pupilId?: string;
  };
  if (!date || !startTime || !pickup || !dropoff) {
    return NextResponse.json({ error: "Date, start time, pickup address and drop-off address are all required." }, { status: 400 });
  }
  const duration = [60, 90, 120].includes(Number(durationMinutes)) ? Number(durationMinutes) : 60;
  const pupil = pupilId || "pupil-1";

  // Re-check the slot against the full availability rules (teaching
  // hours, 1hr work buffer, flat 30-min gap, max 30-min travel).
  const slots = getAvailability(14, { durationMinutes: duration, pickup, dropoff, pupilId: pupil });
  const slot = slots.find((s) => s.date === date && s.startTime === startTime);
  if (!slot || !slot.available) {
    return NextResponse.json({ error: slot?.reason ? `That slot is not available: ${slot.reason}.` : "That slot is not available." }, { status: 409 });
  }

  const lesson: Lesson = {
    id: `lesson-${Date.now()}`,
    pupilId: pupil,
    pupilName: "Demo Pupil",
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
    createdAt: new Date().toISOString(),
  };
  addLesson(lesson);
  // Production: also create the event on BOOKED_LESSONS_CALENDAR_ID
  // via the Google Calendar API here (see README).
  return NextResponse.json({ lesson }, { status: 201 });
}

/** PATCH /api/bookings — amend or cancel. Body: { id, date?, startTime?, durationMinutes?, pickup?, dropoff?, status? }
 * Amending a time runs the SAME availability re-check as booking
 * (teaching hours, 1hr work buffer, flat 30-min gap, max 30-min
 * travel), ignoring the lesson being amended itself. Cancelling
 * does not need a check. */
export async function PATCH(req: Request) {
  const body = await req.json().catch(() => ({}));
  const { id, date, startTime, durationMinutes, pickup, dropoff, status } = body as {
    id?: string; date?: string; startTime?: string; durationMinutes?: number;
    pickup?: string; dropoff?: string; status?: "cancelled" | "booked";
  };
  if (!id) return NextResponse.json({ error: "Lesson id is required." }, { status: 400 });
  const existing = lessons.find((l) => l.id === id);
  if (!existing) return NextResponse.json({ error: "Lesson not found." }, { status: 404 });
  if (status !== "cancelled" && (date || startTime || durationMinutes || pickup || dropoff)) {
    const newDate = date || existing.date;
    const newStart = startTime || existing.startTime;
    const newDuration = durationMinutes || existing.durationMinutes;
    const newPickup = pickup || existing.pickup;
    const newDropoff = dropoff || existing.dropoff || existing.pickup;
    const slots = getAvailability(14, {
      durationMinutes: newDuration, pickup: newPickup, dropoff: newDropoff,
      pupilId: existing.pupilId, excludeLessonId: id,
    });
    const slot = slots.find((s) => s.date === newDate && s.startTime === newStart);
    if (!slot || !slot.available) {
      return NextResponse.json({ error: slot?.reason ? `That amended time is not available: ${slot.reason}.` : "That amended time is not available." }, { status: 409 });
    }
  }
  const patch: Partial<Lesson> = {};
  if (date) patch.date = date;
  if (startTime) patch.startTime = startTime;
  if (durationMinutes) {
    patch.durationMinutes = durationMinutes;
    const existing = lessons.find((l) => l.id === id);
    if (existing) patch.priceGbp = getPriceGbp(existing.pupilId, durationMinutes);
  }
  if (pickup) patch.pickup = pickup;
  if (dropoff) patch.dropoff = dropoff;
  if (status) patch.status = status;
  const updated = updateLesson(id, patch);
  if (!updated) return NextResponse.json({ error: "Lesson not found." }, { status: 404 });
  return NextResponse.json({ lesson: updated, lessons: lessons.filter((l) => l.status === "booked") });
}
