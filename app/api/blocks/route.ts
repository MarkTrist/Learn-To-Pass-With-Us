import { NextResponse } from "next/server";
import {
  addBlockedTime,
  deleteBlockedTime,
  getBlockedTimes,
  getLessons,
} from "../../../lib/data";
import { BLOCK_BUFFER_MINUTES, toMinutes } from "../../../lib/availability";
import type { BlockedTime } from "../../../lib/types";
import { notifyRemovedBlockSlotOpened } from "../../../lib/slot-alerts";

/**
 * Blocked-out time — holiday, appointments, days off.
 *
 * GET    /api/blocks          -> { blocks: BlockedTime[] }
 * POST   /api/blocks          -> create; body { dateFrom, dateTo?,
 *                                startTime?, endTime?, note? }.
 *                                No start/end time = all day, every
 *                                day in the range. Timed blocks are
 *                                a single day. Returns { block,
 *                                clashes } — booked lessons already
 *                                in (or within 30 minutes of) the
 *                                blocked time. They are NOT
 *                                cancelled automatically; the
 *                                instructor decides.
 * DELETE /api/blocks { id }   -> remove a block.
 *
 * Availability (lib/availability.ts) refuses slots overlapping a
 * block or within 30 minutes either side, for booking and
 * amending alike. The note is the instructor's private label and
 * is never shown to pupils.
 *
 * Demo-auth caveat, as elsewhere: the route trusts the caller is
 * the instructor (the UI only shows it to the instructor).
 * Production should check the Auth.js session role here.
 */

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_RE = /^\d{2}:\d{2}$/;

export async function GET() {
  const blocks = await getBlockedTimes();
  return NextResponse.json({ blocks });
}

export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));
  const dateFrom = String(body.dateFrom || "");
  const dateTo = String(body.dateTo || dateFrom);
  const startTime = body.startTime ? String(body.startTime) : undefined;
  const endTime = body.endTime ? String(body.endTime) : undefined;
  const note = body.note ? String(body.note).trim().slice(0, 120) : undefined;

  if (!DATE_RE.test(dateFrom) || !DATE_RE.test(dateTo)) {
    return NextResponse.json({ error: "Choose a date to block out." }, { status: 400 });
  }
  if (dateTo < dateFrom) {
    return NextResponse.json({ error: "The end date is before the start date." }, { status: 400 });
  }
  const rangeDays =
    (new Date(`${dateTo}T00:00:00Z`).getTime() - new Date(`${dateFrom}T00:00:00Z`).getTime()) / 86400000;
  if (rangeDays > 366) {
    return NextResponse.json({ error: "That block is over a year long — shorten the dates." }, { status: 400 });
  }
  if ((startTime && !endTime) || (!startTime && endTime)) {
    return NextResponse.json({ error: "Give both a start and an end time, or tick all day." }, { status: 400 });
  }
  if (startTime && endTime) {
    if (!TIME_RE.test(startTime) || !TIME_RE.test(endTime) || toMinutes(endTime) <= toMinutes(startTime)) {
      return NextResponse.json({ error: "The end time must be after the start time." }, { status: 400 });
    }
    if (dateFrom !== dateTo) {
      return NextResponse.json(
        { error: "A timed block is for one day — for a longer break, block whole days." },
        { status: 400 },
      );
    }
  }

  const block: BlockedTime = {
    id: `block-${Date.now()}`,
    dateFrom,
    dateTo,
    startTime,
    endTime,
    note: note || undefined,
    createdAt: new Date().toISOString(),
  };
  await addBlockedTime(block);

  // Warn about lessons already booked in the blocked time (or
  // within the 30-minute clear time either side). They stay
  // booked — cancelling a pupil's lesson is the instructor's call.
  const lessons = await getLessons();
  const clashes = lessons
    .filter((l) => l.status === "booked" && l.date >= dateFrom && l.date <= dateTo)
    .filter((l) => {
      if (!startTime || !endTime) return true;
      const lStart = toMinutes(l.startTime);
      const lEnd = lStart + l.durationMinutes;
      return lEnd > toMinutes(startTime) - BLOCK_BUFFER_MINUTES && lStart < toMinutes(endTime) + BLOCK_BUFFER_MINUTES;
    })
    .sort((a, b) => `${a.date} ${a.startTime}`.localeCompare(`${b.date} ${b.startTime}`))
    .map((l) => ({
      id: l.id,
      pupilName: l.pupilName,
      date: l.date,
      startTime: l.startTime,
      durationMinutes: l.durationMinutes,
    }));

  return NextResponse.json({ block, clashes });
}

export async function DELETE(req: Request) {
  const body = await req.json().catch(() => ({}));
  const id = String(body.id || "");
  if (!id) {
    return NextResponse.json({ error: "Which block should be removed?" }, { status: 400 });
  }
  const block = (await getBlockedTimes()).find((b) => b.id === id);
  const removed = await deleteBlockedTime(id);
  if (!removed || !block) {
    return NextResponse.json({ error: "That block was not found." }, { status: 404 });
  }
  // Slot alerts: opted-in pupils hear about the earliest slot
  // this frees (after deletion, so availability is current).
  await notifyRemovedBlockSlotOpened(block).catch(() => undefined);
  return NextResponse.json({ removed: true });
}
