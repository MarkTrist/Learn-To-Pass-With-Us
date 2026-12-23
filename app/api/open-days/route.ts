import { NextResponse } from "next/server";
import {
  addOpenDay,
  deleteOpenDay,
  getBlockedTimes,
  getOpenDays,
  getUserById,
} from "../../../lib/data";
import { blocksForDate, dayInfoForDate, getWorkShifts } from "../../../lib/availability";
import { notifyOpenedDaySlotOpened } from "../../../lib/slot-alerts";

/**
 * Open rest days (Mark, 2026-12-23).
 *
 * Since the Connecteam rule change, a day with nothing in
 * Mark's Connecteam calendar is blocked automatically; entering
 * a shift frees slots around it. Rest days are blank in
 * Connecteam, so Mark marks the ones he wants to teach on here,
 * from his Schedule page.
 *
 * GET    /api/open-days -> { openDays, next14 } where next14
 *        lists each of the next 14 days as shift / rest /
 *        marked-open / blocked, so Mark can see at a glance
 *        which days pupils can book.
 * POST   /api/open-days { date, instructorId } -> mark open.
 *        Opted-in pupils get a slot alert if the day was not
 *        already bookable and a slot genuinely fits.
 * DELETE /api/open-days { date, instructorId } -> unmark.
 *        Existing bookings that day are untouched.
 */

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function londonToday(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/London" }).format(new Date());
}

function dateAddDays(iso: string, days: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

async function requireInstructor(instructorId: unknown): Promise<boolean> {
  if (!instructorId) return false;
  const user = await getUserById(String(instructorId));
  return user?.role === "instructor";
}

export async function GET() {
  const openDays = await getOpenDays();
  const openDates = new Set(openDays.map((o) => o.date));
  const today = londonToday();
  const next14: { date: string; state: string }[] = [];
  try {
    const [entries, blocks] = await Promise.all([
      getWorkShifts(today, dateAddDays(today, 13)),
      getBlockedTimes(),
    ]);
    for (let d = 0; d < 14; d++) {
      const date = dateAddDays(today, d);
      const info = dayInfoForDate(date, entries, openDates);
      const allDayBlock = blocksForDate(date, blocks).some(
        (b) => b.start === 0 && b.end === 24 * 60,
      );
      const state = allDayBlock
        ? "blocked-out"
        : info.isMarkedOpen
          ? "marked-open"
          : info.hasShift
            ? "shift"
            : info.isRestDay
              ? "rest"
              : info.isBankHoliday
                ? "bank-holiday"
                : info.isHoliday
                  ? "holiday"
                : info.isLeaveDay
                ? "leave"
                : "blocked";
      next14.push({ date, state });
    }
  } catch {
    // Calendar unreadable: report the marks only; the Schedule
    // page explains availability cannot be checked right now.
    for (let d = 0; d < 14; d++) {
      const date = dateAddDays(today, d);
      next14.push({ date, state: openDates.has(date) ? "marked-open" : "unknown" });
    }
  }
  return NextResponse.json({ openDays, next14 });
}

export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));
  const date = String(body.date || "");
  if (!DATE_RE.test(date)) {
    return NextResponse.json({ error: "Choose a date to open for lessons." }, { status: 400 });
  }
  if (!(await requireInstructor(body.instructorId))) {
    return NextResponse.json({ error: "Only the instructor can open a day for lessons." }, { status: 403 });
  }
  // Was the day already bookable (shift/rest entry/already
  // marked)? If so there is nothing new to alert pupils about.
  let wasBookable = false;
  try {
    const entries = await getWorkShifts(date, date);
    const openDates = new Set((await getOpenDays()).map((o) => o.date));
    wasBookable = dayInfoForDate(date, entries, openDates).bookable;
  } catch {
    wasBookable = false;
  }
  const added = await addOpenDay(date);
  if (added && !wasBookable) {
    await notifyOpenedDaySlotOpened(date).catch(() => undefined);
  }
  return NextResponse.json({ openDays: await getOpenDays(), added });
}

export async function DELETE(req: Request) {
  const body = await req.json().catch(() => ({}));
  const date = String(body.date || "");
  if (!DATE_RE.test(date)) {
    return NextResponse.json({ error: "Which day should be closed again?" }, { status: 400 });
  }
  if (!(await requireInstructor(body.instructorId))) {
    return NextResponse.json({ error: "Only the instructor can close a day." }, { status: 403 });
  }
  const removed = await deleteOpenDay(date);
  return NextResponse.json({ openDays: await getOpenDays(), removed });
}
