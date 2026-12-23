import { NextResponse } from "next/server";
import { addHourCredit, getBlockedTimes, getHoursBalanceMinutes, getLessonById, getLessons, getOpenDays, updateLesson } from "../../../lib/data";
import { blocksForDate, checkSlot, dayInfoForDate, getWorkShifts, prepareTravelMinutes, shiftsForDate, toMinutes } from "../../../lib/availability";
import { getPriceGbp, getRemainderPriceGbp } from "../../../lib/pricing";
import { createBookedLesson, syncLessonToCalendar } from "../../../lib/bookings";
import { deleteBookedLessonEvent, isBookedLessonsConfigured, updateBookedLessonEvent } from "../../../lib/google-calendar";
import type { Lesson } from "../../../lib/types";
import { sendLessonEmails } from "../../../lib/email";
import { sendLessonPush } from "../../../lib/push";
import { notifyAmendedLessonSlotOpened, notifyCancelledLessonSlotOpened } from "../../../lib/slot-alerts";

/** Lessons the dashboard and schedule show: booked and completed.
 * Cancelled lessons are hidden everywhere (they are still in the
 * database, and their Google Calendar events are deleted on cancel).
 * A completed lesson keeps its calendar event. */
const isVisible = (l: Lesson) => l.status === "booked" || l.status === "completed";

/** GET /api/bookings — list booked and completed lessons.
 * Pupils see only their own lessons (?pupilId=…&role=pupil);
 * the instructor sees all. Callers pass their own demo-session
 * id and role — the dashboard and schedule pages do this. (Real
 * session-based enforcement is on the production hardening list;
 * this stops pupils seeing each other's lessons in the UI.) */
export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const pupilId = searchParams.get("pupilId") || undefined;
  const role = searchParams.get("role") || undefined;
  const lessons = await getLessons();
  const visible = lessons.filter(isVisible);
  if (role === "pupil" && pupilId) {
    return NextResponse.json({ lessons: visible.filter((l) => l.pupilId === pupilId) });
  }
  return NextResponse.json({ lessons: visible });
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
  // Shared logic in lib/bookings.ts — it validates the input,
  // re-checks the slot against the full availability rules
  // (teaching hours, 1hr work buffer, flat 30-min gap, max 30-min
  // travel) inside a database transaction and works out the price
  // server-side. The Stripe webhook uses the same function, so a
  // paid lesson is created by exactly the same rules.
  const result = await createBookedLesson(body);
  if ("error" in result) {
    return NextResponse.json({ error: result.error }, { status: result.status });
  }
  return NextResponse.json({ lesson: result.lesson }, { status: 201 });
}

/** PATCH /api/bookings — amend, cancel, mark done, or mark cash received.
 * Body: { id, date?, startTime?, durationMinutes?, pickup?, dropoff?, status?, paymentStatus? }
 * - Amend (date/startTime/durationMinutes/pickup/dropoff): booked lessons
 *   only. Runs the SAME availability re-check as booking (teaching
 *   hours, 1hr work buffer, flat 30-min gap, max 30-min travel),
 *   ignoring the lesson being amended itself. Cancelling does not
 *   need a check.
 * - status "completed": booked lessons only. A completed lesson keeps
 *   its Google Calendar event — it is not deleted.
 * - status "cancelled": deletes the calendar event, as before.
 * - paymentStatus "paid": cash lessons only (paymentMethod "cash").
 *   Marks a cash lesson as paid once the money is received. */
export async function PATCH(req: Request) {
  const body = await req.json().catch(() => ({}));
  const { id, date, startTime, durationMinutes, pickup, dropoff, status, paymentStatus, cancelReason } = body as {
    id?: string; date?: string; startTime?: string; durationMinutes?: number;
    pickup?: string; dropoff?: string; status?: "cancelled" | "booked" | "completed";
    paymentStatus?: "paid"; cancelReason?: string;
  };
  const reason = typeof cancelReason === "string" ? cancelReason.trim().slice(0, 500) : "";
  if (!id) return NextResponse.json({ error: "Lesson id is required." }, { status: 400 });
  const existing = await getLessonById(id);
  if (!existing) return NextResponse.json({ error: "Lesson not found." }, { status: 404 });
  const isAmend = Boolean(date || startTime || durationMinutes || pickup || dropoff);
  // Marking a lesson done: only from booked, and never combined with
  // an amend in the same request.
  if (status === "completed") {
    if (existing.status !== "booked") {
      return NextResponse.json({ error: "Only a booked lesson can be marked as done." }, { status: 409 });
    }
    if (isAmend) {
      return NextResponse.json({ error: "A lesson cannot be amended and marked as done in one step." }, { status: 400 });
    }
  }
  // Amending only applies to booked lessons.
  if (isAmend && existing.status !== "booked") {
    return NextResponse.json({ error: "Only a booked lesson can be amended." }, { status: 409 });
  }
  // Marking cash received: only a cash lesson that is not cancelled.
  if (paymentStatus !== undefined) {
    if (paymentStatus !== "paid") {
      return NextResponse.json({ error: "paymentStatus must be \"paid\"." }, { status: 400 });
    }
    // Cash lessons, and split lessons whose remainder is cash due.
    if (existing.paymentMethod !== "cash" && !(existing.paymentMethod === "block" && existing.paymentStatus === "cash-due")) {
      return NextResponse.json({ error: "Only a cash lesson can be marked as paid." }, { status: 400 });
    }
    if (existing.status === "cancelled") {
      return NextResponse.json({ error: "A cancelled lesson cannot be marked as paid." }, { status: 409 });
    }
  }
  if (status !== "cancelled" && !existing.isTest && (date || startTime || durationMinutes || pickup || dropoff)) {
    const newDate = date || existing.date;
    const newStart = startTime || existing.startTime;
    const newDuration = durationMinutes || existing.durationMinutes;
    const newPickup = pickup || existing.pickup;
    const newDropoff = dropoff || existing.dropoff || existing.pickup;
    // Re-validate with checkSlot directly so address-only amends
    // and lessons beyond the 14-day booking window are checked
    // too: live travel to/from neighbouring lessons, gaps, shift
    // and block buffers. On failure nothing has changed yet.
    let allLessons, shifts, blocks, openDays;
    try {
      [allLessons, shifts, blocks, openDays] = await Promise.all([
        getLessons(), getWorkShifts(newDate, newDate), getBlockedTimes(), getOpenDays(),
      ]);
    } catch {
      // Fail safe: cannot read Connecteam, so cannot confirm the
      // new time is open. Booking stays unchanged.
      return NextResponse.json(
        { error: "Availability could not be checked just now — your booking is unchanged. Please try again in a moment." },
        { status: 503 },
      );
    }
    const opts = {
      durationMinutes: newDuration, pickup: newPickup, dropoff: newDropoff,
      pupilId: existing.pupilId, excludeLessonId: id,
    };
    const travelMinutes = await prepareTravelMinutes(opts, allLessons);
    const dayLessons = allLessons.filter(
      (l) => l.date === newDate && l.status === "booked" && l.id !== id,
    );
    const check = checkSlot(
      toMinutes(newStart), newDuration, dayLessons,
      shiftsForDate(newDate, shifts),
      {
        ...opts, travelMinutes,
        // Connecteam rule: moving to another day needs that day
        // open (shift / rest entry / marked open). Amending
        // within the lesson's own day (time, length, addresses)
        // is always allowed — existing bookings are untouched
        // by the rule even if their day later looks empty.
        dayBookable:
          newDate === existing.date ||
          dayInfoForDate(newDate, shifts, new Set(openDays.map((o) => o.date))).bookable,
      },
      blocksForDate(newDate, blocks),
    );
    if (!check.available) {
      return NextResponse.json(
        { error: `That change does not fit: ${check.reason || "not available"}. Your booking is unchanged.` },
        { status: 409 },
      );
    }
  }
  // Banked hours: a lesson using hours drew minutes from the
  // pupil's balance when booked (hoursDrawnMinutes; older block
  // lessons drew their whole duration). Cancelling refunds exactly
  // what was drawn. Amending the length re-splits the lesson:
  // hours cover as much as the balance allows, the rest is the
  // paid remainder. Checked before anything changes.
  const isBlock = existing.paymentMethod === "block";
  const drawnBefore = isBlock ? existing.hoursDrawnMinutes || existing.durationMinutes : 0;
  let hoursDelta = 0; // positive refunds the pupil, negative draws
  let drawnAfter = drawnBefore;
  if (isBlock && status === "cancelled" && existing.status !== "cancelled") {
    hoursDelta = drawnBefore;
  } else if (
    isBlock && durationMinutes && durationMinutes !== existing.durationMinutes && status !== "cancelled"
  ) {
    const balance = await getHoursBalanceMinutes(existing.pupilId);
    drawnAfter = Math.min(balance + drawnBefore, durationMinutes);
    hoursDelta = drawnBefore - drawnAfter;
  }
  const patch: Partial<Lesson> = {};
  if (date) patch.date = date;
  if (startTime) patch.startTime = startTime;
  if (durationMinutes) {
    patch.durationMinutes = durationMinutes;
    if (!isBlock) {
      patch.priceGbp = await getPriceGbp(existing.pupilId, durationMinutes);
    } else if (durationMinutes !== existing.durationMinutes) {
      // Re-split: record the new draw and reprice the remainder.
      // A remainder already paid by card keeps its price (any
      // difference is settled between instructor and pupil);
      // cash-due and free remainders are repriced.
      patch.hoursDrawnMinutes = drawnAfter;
      if (existing.paymentStatus !== "paid" || existing.priceGbp === 0) {
        patch.priceGbp = await getRemainderPriceGbp(existing.pupilId, durationMinutes - drawnAfter);
        patch.paymentStatus = patch.priceGbp > 0 ? "cash-due" : existing.paymentStatus === "cash-due" ? "paid" : existing.paymentStatus;
      }
    }
  }
  if (pickup) patch.pickup = pickup;
  if (dropoff) patch.dropoff = dropoff;
  if (status) patch.status = status;
  if (paymentStatus) patch.paymentStatus = paymentStatus;
  const updated = await updateLesson(id, patch);
  if (!updated) return NextResponse.json({ error: "Lesson not found." }, { status: 404 });

  if (hoursDelta !== 0) {
    await addHourCredit({
      id: `hours-${Date.now()}-${id}`,
      pupilId: existing.pupilId,
      minutes: hoursDelta,
      amountGbp: 0,
      kind: hoursDelta > 0 ? "refund" : "lesson",
      lessonId: id,
      note: status === "cancelled" ? "Lesson cancelled — hours refunded" : "Lesson length amended",
      createdAt: new Date().toISOString(),
    });
  }

  // Keep the booked-lessons Google Calendar in step — best-effort,
  // never a failed amend/cancel. Cancelling deletes the event;
  // amending updates it (or creates it if the lesson never got one,
  // e.g. it was booked before live calendar writing was set up).
  if (isBookedLessonsConfigured()) {
    try {
      if (status === "cancelled") {
        if (existing.googleEventId) await deleteBookedLessonEvent(existing.googleEventId);
      } else if (date || startTime || durationMinutes || pickup || dropoff) {
        if (updated.googleEventId) {
          await updateBookedLessonEvent(updated.googleEventId, updated);
        } else {
          await syncLessonToCalendar(updated);
        }
      }
    } catch (err) {
      console.warn(
        `[bookings] Could not sync lesson ${id} to the booked-lessons calendar (amend/cancel itself succeeded):`,
        err instanceof Error ? err.message : err,
      );
    }
  }

  // Cancellation / amendment emails, best-effort.
  if (status === "cancelled" && existing.status !== "cancelled") {
    await sendLessonEmails("cancelled", updated, reason || undefined).catch(() => undefined);
    await sendLessonPush("cancelled", updated, reason || undefined).catch(() => undefined);
    // Slot alerts: opted-in pupils are first to hear the freed
    // slot opened (push only, capped/deduped in lib/slot-alerts.ts).
    await notifyCancelledLessonSlotOpened(updated).catch(() => undefined);
  } else if (date || startTime || durationMinutes || pickup || dropoff) {
    await sendLessonEmails("amended", updated).catch(() => undefined);
    await sendLessonPush("amended", updated).catch(() => undefined);
    // Slot alerts: a move frees the old slot just like a
    // cancellation does (Mark, 2026-12-18 — any change alerts).
    // Address-only amends free nothing and alert nobody; the
    // guardrails live in lib/slot-alerts.ts.
    await notifyAmendedLessonSlotOpened(existing, updated).catch(() => undefined);
  }

  const lessons = await getLessons();
  const visible = lessons.filter(isVisible);
  const { pupilId: callerPupilId, role: callerRole } = body as { pupilId?: string; role?: string };
  if (callerRole === "pupil" && callerPupilId) {
    return NextResponse.json({ lesson: updated, lessons: visible.filter((l) => l.pupilId === callerPupilId) });
  }
  return NextResponse.json({ lesson: updated, lessons: visible });
}
