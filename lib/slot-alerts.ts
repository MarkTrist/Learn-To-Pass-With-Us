import {
  blocksForDate,
  checkSlot,
  dayInfoForDate,
  getWorkShifts,
  shiftsForDate,
  TEACHING_LAST_START_MINUTES,
  TEACHING_START_MINUTES,
  toMinutes,
} from "./availability";
import { getBlockedTimes, getLessons, getOpenDays } from "./data";
import { ensureSchema, runInTransaction, sql } from "./db";
import { isPushConfigured, sendPushToUser } from "./push";
import type { BlockedTime, Lesson } from "./types";

/**
 * Slot alerts (Dec 2026) — the selling point for turning
 * notifications on: pupils who opt in ("Alert me when slots open
 * up") are first to hear when a cancellation, an amend that moves
 * a lesson, or a removed block frees a bookable slot, first come
 * first served.
 *
 * Push only, deliberately: an email would arrive too late to be
 * first, and would spam inboxes. The toggle UI says notifications
 * must be on. Best-effort like every other push — a failure here
 * never fails the cancellation/unblock that triggered it.
 *
 * Guardrails so nobody gets pinged all day:
 * - only slots in the 14-day booking window, still in the future
 *   (Europe/London), starting in teaching hours;
 * - only a slot that is genuinely bookable now (checked with the
 *   same checkSlot rules as booking: shifts, remaining blocks,
 *   neighbouring lessons and the 30-minute gap);
 * - never the pupil whose lesson was cancelled, never the
 *   instructor, never archived pupils, never a pupil who already
 *   has a lesson overlapping the slot;
 * - max 3 alerts per pupil per London calendar day, and the same
 *   slot (date + start + end) is never alerted to a pupil twice,
 *   even if a cancellation and an unblock free it separately.
 */

const MAX_ALERTS_PER_DAY = 3;
const BOOKING_WINDOW_DAYS = 14; // today + 13, as on the Book page

export interface OpenSlot {
  date: string; // YYYY-MM-DD
  startMinutes: number;
  durationMinutes: number;
}

function londonToday(): { date: string; minutes: number } {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/London",
    year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).formatToParts(new Date());
  const get = (t: string) => parts.find((p) => p.type === t)?.value || "00";
  return {
    date: `${get("year")}-${get("month")}-${get("day")}`,
    minutes: Number(get("hour")) * 60 + Number(get("minute")),
  };
}

function dateAddDays(iso: string, days: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

function toTime(minutes: number): string {
  return `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
}

/** In the booking window, in the future, starting in teaching hours. */
function isAlertable(slot: OpenSlot): boolean {
  const today = londonToday();
  if (slot.date < today.date || slot.date > dateAddDays(today.date, BOOKING_WINDOW_DAYS - 1)) return false;
  if (slot.date === today.date && slot.startMinutes <= today.minutes) return false;
  return (
    slot.startMinutes >= TEACHING_START_MINUTES &&
    slot.startMinutes <= TEACHING_LAST_START_MINUTES &&
    slot.durationMinutes >= 60
  );
}

function slotWhen(slot: OpenSlot): string {
  const d = new Date(`${slot.date}T00:00:00Z`);
  const date = d.toLocaleDateString("en-GB", {
    weekday: "short", day: "numeric", month: "short", timeZone: "UTC",
  });
  return `${date}, ${toTime(slot.startMinutes)}–${toTime(slot.startMinutes + slot.durationMinutes)}`;
}

/**
 * Push an opened slot to opted-in pupils. `excludeUserId` is the
 * pupil whose lesson was cancelled (they already get the
 * cancellation push; "a slot opened" would be noise).
 */
export async function notifySlotOpened(slot: OpenSlot, excludeUserId?: string): Promise<void> {
  try {
    if (!isPushConfigured() || !isAlertable(slot)) return;
    await ensureSchema();
    const today = londonToday().date;
    const slotKey = `${slot.date}|${slot.startMinutes}|${slot.startMinutes + slot.durationMinutes}`;

    // Pupils already booked over this slot cannot take it.
    const lessons = await getLessons();
    const busy = new Set(
      lessons
        .filter((l) => l.status === "booked" && l.date === slot.date)
        .filter((l) => {
          const s = toMinutes(l.startTime);
          return s < slot.startMinutes + slot.durationMinutes && slot.startMinutes < s + l.durationMinutes;
        })
        .map((l) => l.pupilId),
    );

    // Opted-in, active pupils with at least one device subscribed
    // (no device = no ping, and no cap/dedupe row wasted on them).
    const { rows } = await sql`
      SELECT DISTINCT u.id FROM users u
      JOIN push_subscriptions p ON p.user_id = u.id
      WHERE u.role = 'pupil' AND u.slot_alerts = TRUE AND u.archived_at IS NULL`;
    const recipients = rows
      .map((r) => String(r.id))
      .filter((id) => id !== excludeUserId && !busy.has(id));

    for (const userId of recipients) {
      // Claim this alert atomically: dedupe on (user, slot) and
      // enforce the daily cap under a per-user advisory lock, so
      // two cancellations at once cannot double-ping or burst the cap.
      const claimed = await runInTransaction(async (client) => {
        await client.sql`SELECT pg_advisory_xact_lock(hashtext(${userId}))`;
        const { rows: countRows } = await client.sql`
          SELECT COUNT(*) AS n FROM slot_alert_log
          WHERE user_id = ${userId} AND sent_on = ${today}`;
        if (Number(countRows[0]?.n ?? 0) >= MAX_ALERTS_PER_DAY) return false;
        const { rowCount } = await client.sql`
          INSERT INTO slot_alert_log (id, user_id, slot_key, sent_on)
          VALUES (${`slot-alert-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`},
                  ${userId}, ${slotKey}, ${today})
          ON CONFLICT (user_id, slot_key) DO NOTHING`;
        return (rowCount ?? 0) > 0;
      }).catch(() => false);
      if (!claimed) continue;
      await sendPushToUser(userId, {
        title: "Lesson slot opened",
        body: `A slot just opened: ${slotWhen(slot)} — tap to book. First come, first served.`,
        url: "/book",
      });
    }
  } catch (err) {
    console.warn("[slot-alerts] notifySlotOpened failed:", err instanceof Error ? err.message : err);
  }
}

/**
 * Earliest genuinely-bookable standard slot inside a freed window
 * on one date, or null. Scans the 30-minute booking grid; at each
 * start tries the longest standard duration that fits the window.
 */
async function firstBookableInWindow(
  date: string,
  windowStart: number,
  windowEnd: number,
  durations: number[],
  mustOverlap?: { start: number; end: number },
): Promise<OpenSlot | null> {
  let lessons, blocks, shifts, openDays;
  try {
    [lessons, blocks, shifts, openDays] = await Promise.all([
      getLessons(), getBlockedTimes(), getWorkShifts(date, date), getOpenDays(),
    ]);
  } catch {
    return null; // cannot read Connecteam — alert nobody rather than guess
  }
  // Connecteam rule: a freed slot on a day that is not open
  // (no shift / rest entry / open mark) is not bookable, so it
  // must not be alerted.
  const dayBookable = dayInfoForDate(
    date, shifts, new Set(openDays.map((o) => o.date)),
  ).bookable;
  if (!dayBookable) return null;
  const dayLessons = lessons.filter((l) => l.date === date && l.status === "booked");
  const dayShifts = shiftsForDate(date, shifts);
  const dayBlocks = blocksForDate(date, blocks);
  const firstStart = Math.max(
    TEACHING_START_MINUTES,
    Math.ceil(windowStart / 30) * 30,
  );
  for (let start = firstStart; start <= TEACHING_LAST_START_MINUTES; start += 30) {
    for (const duration of durations) {
      if (start + duration > windowEnd) continue;
      // For a removed timed block, only slots the block (plus its
      // 30-minute clear time) was actually keeping unbookable count
      // as "just opened" — not slots that were free all along.
      if (mustOverlap && !(start + duration > mustOverlap.start && start < mustOverlap.end)) continue;
      const slot = { date, startMinutes: start, durationMinutes: duration };
      if (!isAlertable(slot)) continue;
      if (checkSlot(start, duration, dayLessons, dayShifts, { dayBookable }, dayBlocks).available) return slot;
    }
  }
  return null;
}

/**
 * A lesson was cancelled (by pupil or instructor, including a
 * cleared practical-test slot): alert the freed time. A 3-hour
 * test window is offered as the longest standard lesson that fits
 * inside it in teaching hours — pupils cannot book 3 hours.
 */
export async function notifyCancelledLessonSlotOpened(lesson: Lesson): Promise<void> {
  try {
    const start = toMinutes(lesson.startTime);
    const slot = await firstBookableInWindow(
      lesson.date, start, start + lesson.durationMinutes, [120, 90, 60],
    );
    if (slot) await notifySlotOpened(slot, lesson.pupilId);
  } catch (err) {
    console.warn("[slot-alerts] cancelled-lesson alert failed:", err instanceof Error ? err.message : err);
  }
}

/**
 * A lesson was amended to a different date/time (by pupil or
 * instructor, including a moved practical-test slot): alert the
 * vacated old time, with the same guardrails as a cancellation.
 * Call AFTER the amend is saved, so availability checks see the
 * lesson in its new place — including the 30-minute gap to it.
 *
 * - Address-only amends (same date, start and length) free
 *   nothing: no alert.
 * - If the new time overlaps the old, only the freed portion(s)
 *   are offered — e.g. shortening 10:00–12:00 to 10:00–11:00
 *   frees 11:00–12:00, and even that only alerts if a standard
 *   lesson genuinely fits there with the gap to the moved lesson.
 * - Lengthening a lesson frees nothing.
 * - One alert per amend (the earliest bookable freed slot), even
 *   if both ends were trimmed.
 */
export async function notifyAmendedLessonSlotOpened(
  before: Lesson,
  after: Lesson,
): Promise<void> {
  try {
    if (
      before.date === after.date &&
      before.startTime === after.startTime &&
      before.durationMinutes === after.durationMinutes
    ) {
      return; // address-only (or no-op) amend — nothing freed
    }
    const oldStart = toMinutes(before.startTime);
    const oldEnd = oldStart + before.durationMinutes;
    // Freed windows on the old date: the whole old slot if the
    // lesson moved to another day, else old minus new.
    const windows: { start: number; end: number }[] = [];
    if (before.date !== after.date) {
      windows.push({ start: oldStart, end: oldEnd });
    } else {
      const newStart = toMinutes(after.startTime);
      const newEnd = newStart + after.durationMinutes;
      if (newStart > oldStart) windows.push({ start: oldStart, end: Math.min(oldEnd, newStart) });
      if (newEnd < oldEnd) windows.push({ start: Math.max(oldStart, newEnd), end: oldEnd });
    }
    for (const w of windows) {
      if (w.end - w.start < 60) continue; // no standard lesson fits
      const slot = await firstBookableInWindow(
        before.date, w.start, w.end, [120, 90, 60],
      );
      if (slot) {
        await notifySlotOpened(slot, before.pupilId);
        return;
      }
    }
  } catch (err) {
    console.warn("[slot-alerts] amended-lesson alert failed:", err instanceof Error ? err.message : err);
  }
}

/**
 * Blocked time was removed: alert the earliest slot it frees
 * (one alert, even for a week-long holiday block). Call AFTER the
 * block is deleted, so availability sees the remaining blocks.
 */
export async function notifyRemovedBlockSlotOpened(block: BlockedTime): Promise<void> {
  try {
    const today = londonToday().date;
    const lastDate = dateAddDays(today, BOOKING_WINDOW_DAYS - 1);
    if (block.startTime && block.endTime) {
      const bStart = toMinutes(block.startTime);
      const bEnd = toMinutes(block.endTime);
      const slot = await firstBookableInWindow(
        block.dateFrom,
        TEACHING_START_MINUTES,
        TEACHING_LAST_START_MINUTES + 60,
        [60],
        { start: bStart - 30, end: bEnd + 30 },
      );
      if (slot) await notifySlotOpened(slot);
      return;
    }
    // All-day block / holiday range: first bookable hour on the
    // first freed day inside the booking window.
    let date = block.dateFrom < today ? today : block.dateFrom;
    while (date <= block.dateTo && date <= lastDate) {
      const slot = await firstBookableInWindow(
        date, TEACHING_START_MINUTES, TEACHING_LAST_START_MINUTES + 60, [60],
      );
      if (slot) {
        await notifySlotOpened(slot);
        return;
      }
      date = dateAddDays(date, 1);
    }
  } catch (err) {
    console.warn("[slot-alerts] removed-block alert failed:", err instanceof Error ? err.message : err);
  }
}

/**
 * A whole day just became bookable — Mark marked a rest day open,
 * or a shift/rest entry first appeared in Connecteam inside the
 * booking window (rota watch). Alert the earliest genuinely
 * bookable hour that day, same guardrails as every other alert.
 * Call AFTER the change is saved/visible.
 */
export async function notifyOpenedDaySlotOpened(date: string): Promise<void> {
  try {
    const slot = await firstBookableInWindow(
      date, TEACHING_START_MINUTES, TEACHING_LAST_START_MINUTES + 60, [60],
    );
    if (slot) await notifySlotOpened(slot);
  } catch (err) {
    console.warn("[slot-alerts] opened-day alert failed:", err instanceof Error ? err.message : err);
  }
}
