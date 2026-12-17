import type { AvailabilitySlot, BlockedTime, Lesson } from "./types";
import { getBlockedTimes, getLessons } from "./data";
import { estimateTravelMinutes, getTravelMinutes, MAX_TRAVEL_MINUTES, travelKey } from "./travel";
import { fetchWorkShifts, isLiveCalendarConfigured } from "./google-calendar";

/**
 * Availability — Mark's rules, set 2026-12-09, last-start rule
 * changed 2026-12-11.
 *
 * Teaching hours: the first lesson starts at 07:00 and the LAST
 * lesson STARTS at 18:00 (6pm), seven days a week — Sundays
 * included. A 1-hour lesson starting at 18:00 finishes at 19:00,
 * a 2-hour lesson at 20:00. Start times are on a 30-minute grid.
 * (Before 2026-12-11 the last lesson had to FINISH by 18:00;
 * Mark changed it so the last available slot to book is 6pm.)
 *
 * Work (Connecteam via Google Calendar): Mark CAN teach on a work
 * day, but a lesson must FINISH at least 1 hour before a work shift
 * starts, and must START at least 1 hour after a work shift ends.
 * Lessons are never offered during a shift itself.
 * Consequence, by design: on a full shift day such as 2026-12-09
 * (08:30–16:30) the morning window is too short (a lesson would
 * have to finish by 07:30), but evening lessons can start at
 * 17:30 or 18:00, an hour after the shift ends.
 *
 * Between lessons: a flat 30 minutes between lessons for DIFFERENT
 * pupils — no back-to-back bookings for a different pupil. That
 * 30 minutes covers write-up / progress notes and travel.
 *
 * The SAME pupil MAY book back-to-back: it is a failsafe for a
 * pupil who meant to book 2 hours instead of 1, or who wants a
 * 4-hour block (e.g. two back-to-back 2-hour lessons). The gap
 * for the same pupil is just the travel time between the lessons.
 *
 * Travel: availability also depends on the drive from the previous
 * lesson's drop-off to this lesson's pickup, and from this lesson's
 * drop-off to the next lesson's pickup. Maximum driving time is
 * 30 minutes. For a different pupil it must fit inside the
 * 30-minute gap; for the same pupil it is the only gap required.
 * See lib/travel.ts — live Google Routes driving times (plus a
 * 5-minute buffer), with the old estimator as fallback.
 *
 * Lessons are read from Postgres (lib/data.ts), so every server
 * copy sees the same bookings. getAvailability() is therefore
 * async. The per-slot rules live in checkSlot(), a pure function
 * over an explicit lesson list — lib/bookings.ts calls it inside
 * its transaction with the lessons read there, so the check and
 * the insert see exactly the same data (see lib/bookings.ts).
 *
 * Google Calendar wiring (see README.md "Google Calendar /
 * Connecteam"): when GOOGLE_CALENDAR_ID and
 * GOOGLE_SERVICE_ACCOUNT_KEY are set, getWorkShifts() reads Mark's
 * real Connecteam rota live from Google Calendar (lib/google-
 * calendar.ts). Until then the demo shifts below (Mark's real
 * Connecteam rota, as known on 2026-12-09) are used, so the booking
 * page always works.
 */

export const TEACHING_START_MINUTES = 7 * 60; // 07:00, first lesson start
export const TEACHING_LAST_START_MINUTES = 18 * 60; // 18:00, last lesson start (6pm slot)
export const GAP_MINUTES = 30; // Flat gap between lessons for different pupils.
export const WORK_BUFFER_MINUTES = 60;
export const BLOCK_BUFFER_MINUTES = 30; // Clear time either side of blocked-out time.

export interface WorkShift {
  date: string; // YYYY-MM-DD, day the shift starts
  startMinutes: number; // minutes from midnight on that date
  endMinutes: number; // may exceed 1440 if it runs past midnight
  summary: string;
}

/** Demo work shifts — Mark's Connecteam rota as known on 2026-12-09. */
export function getDemoWorkShifts(): WorkShift[] {
  return [
    { date: "2026-12-09", startMinutes: 8 * 60 + 30, endMinutes: 16 * 60 + 30, summary: "192" },
    { date: "2026-12-10", startMinutes: 14 * 60 + 30, endMinutes: 24 * 60 + 30, summary: "331" },
    { date: "2026-12-11", startMinutes: 15 * 60 + 30, endMinutes: 24 * 60 + 30, summary: "192" },
    { date: "2026-12-12", startMinutes: 10 * 60 + 30, endMinutes: 19 * 60 + 30, summary: "331" },
    { date: "2026-12-15", startMinutes: 6 * 60 + 45, endMinutes: 16 * 60 + 30, summary: "165-Fordwater School Run" },
  ];
}

export async function getWorkShifts(startDate?: string, endDate?: string): Promise<WorkShift[]> {
  // Live: read Mark's real Connecteam rota from Google Calendar
  // when GOOGLE_CALENDAR_ID + GOOGLE_SERVICE_ACCOUNT_KEY are set
  // (see lib/google-calendar.ts). The date range defaults to the
  // next 14 days. If the live read fails (e.g. Google is briefly
  // unreachable), fall back to the demo rota and log a warning
  // rather than breaking the whole booking page — but the demo rota
  // only covers the dates below, so a stale fallback is visible in
  // the availability source (see /api/availability).
  if (isLiveCalendarConfigured()) {
    const today = new Date().toISOString().slice(0, 10);
    const start = startDate ?? today;
    const end = endDate ?? dateAddDays(today, 13);
    try {
      return await fetchWorkShifts(start, end);
    } catch (err) {
      console.warn(
        "[availability] Live Connecteam calendar read failed, using demo rota fallback:",
        err instanceof Error ? err.message : err,
      );
    }
  }
  return getDemoWorkShifts();
}

export function toMinutes(time: string): number {
  const [h, m] = time.split(":").map(Number);
  return h * 60 + (m || 0);
}

function toTime(minutes: number): string {
  return `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
}

function dateAddDays(iso: string, days: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** Work shifts overlapping a given date, expressed in that date's minutes. */
export function shiftsForDate(date: string, shifts: WorkShift[]): { start: number; end: number; summary: string }[] {
  const out: { start: number; end: number; summary: string }[] = [];
  for (const s of shifts) {
    if (s.date === date) {
      out.push({ start: s.startMinutes, end: Math.min(s.endMinutes, 24 * 60), summary: s.summary });
    }
    // A shift that started yesterday and runs past midnight.
    if (dateAddDays(s.date, 1) === date && s.endMinutes > 24 * 60) {
      out.push({ start: 0, end: s.endMinutes - 24 * 60, summary: s.summary });
    }
  }
  return out;
}

export interface AvailabilityOptions {
  durationMinutes?: number;
  pickup?: string;
  dropoff?: string;
  pupilId?: string;
  /** When amending a lesson, ignore that lesson itself. */
  excludeLessonId?: string;
  /** Explicit lesson list (e.g. read inside a transaction) instead of reading from the database. */
  lessons?: Lesson[];
  /** Explicit blocked-time list instead of reading from the database. */
  blocks?: BlockedTime[];
  /** Practical-test bookings start 1hr before the test, which can
   * be before 07:00 — the teaching-hours window does not apply. */
  allowOutsideTeachingHours?: boolean;
  /** Pre-fetched live travel minutes keyed by travelKey(from,to).
   * checkSlot stays synchronous; callers await
   * prepareTravelMinutes() first. Missing pairs fall back to the
   * estimator, so an unprepared call behaves exactly as before. */
  travelMinutes?: Map<string, number>;
}

/** Blocked-out time on a given date, in that date's minutes. */
export interface DayBlock {
  start: number;
  end: number;
}

/**
 * Blocked times covering a date: an all-day block (no start/end
 * time) covers the whole day; a timed block covers its hours.
 * The note is deliberately not carried through — it is the
 * instructor's private label ("Dentist") and must not reach pupils
 * via availability reasons.
 */
export function blocksForDate(date: string, blocks: BlockedTime[]): DayBlock[] {
  const out: DayBlock[] = [];
  for (const b of blocks) {
    if (date < b.dateFrom || date > b.dateTo) continue;
    if (b.startTime && b.endTime) {
      out.push({ start: toMinutes(b.startTime), end: toMinutes(b.endTime) });
    } else {
      out.push({ start: 0, end: 24 * 60 });
    }
  }
  return out;
}

function travelBetween(opts: AvailabilityOptions, from: string, to: string): number {
  return opts.travelMinutes?.get(travelKey(from, to)) ?? estimateTravelMinutes(from, to);
}

/**
 * Pre-fetch live travel times for every lesson that could sit
 * next to a candidate slot with these pickup/drop-off addresses:
 * previous lesson drop-off -> pickup, and drop-off -> next lesson
 * pickup. Parallel and cached in lib/travel.ts; failures fall
 * back to the estimator inside getTravelMinutes().
 */
export async function prepareTravelMinutes(
  opts: AvailabilityOptions,
  lessons: Lesson[],
): Promise<Map<string, number>> {
  const pairs = new Map<string, [string, string]>();
  for (const l of lessons) {
    if (l.status !== "booked" || l.id === opts.excludeLessonId) continue;
    const before: [string, string] = [l.dropoff || l.pickup, opts.pickup || ""];
    const after: [string, string] = [opts.dropoff || opts.pickup || "", l.pickup];
    pairs.set(travelKey(...before), before);
    pairs.set(travelKey(...after), after);
  }
  const entries = await Promise.all(
    [...pairs.entries()].map(async ([key, [from, to]]) => [key, await getTravelMinutes(from, to)] as const),
  );
  return new Map(entries);
}

/**
 * The per-slot rules, as a pure function over an explicit list of
 * that day's booked lessons and shifts. This is the single source
 * of truth for "is this slot free": getAvailability() uses it to
 * build the slot list, and lib/bookings.ts uses it inside its
 * transaction to re-check the exact slot being booked.
 */
export function checkSlot(
  start: number,
  duration: number,
  dayLessons: Lesson[],
  dayShifts: { start: number; end: number; summary: string }[],
  opts: AvailabilityOptions,
  dayBlocks: DayBlock[] = [],
): { available: boolean; reason?: string } {
  const end = start + duration;

  // Teaching hours: first lesson starts 07:00, last lesson starts
  // 18:00 (it may finish after 18:00). Enforced here as well as in
  // the slot list, so a booking request outside teaching hours is
  // refused even if it never went through the booking screen.
  if (!opts.allowOutsideTeachingHours && (start < TEACHING_START_MINUTES || start > TEACHING_LAST_START_MINUTES)) {
    return { available: false, reason: "Outside teaching hours (first lesson 7am, last lesson starts 6pm)" };
  }

  // Work buffer: finish 1hr before work, start 1hr after work.
  for (const s of dayShifts) {
    if (end > s.start - WORK_BUFFER_MINUTES && start < s.end + WORK_BUFFER_MINUTES) {
      return { available: false, reason: `Work — Connecteam ${s.summary} (1hr either side)` };
    }
  }

  // Blocked-out time (holiday, appointments): no overlap, and
  // 30 minutes clear either side so Mark is not rushing straight
  // from a lesson into an appointment or back.
  for (const b of dayBlocks) {
    if (end > b.start - BLOCK_BUFFER_MINUTES && start < b.end + BLOCK_BUFFER_MINUTES) {
      return { available: false, reason: "Unavailable" };
    }
  }

  // Existing lessons: overlap, flat 30-min gap (different
  // pupils only), and travel. Same pupil: back-to-back is
  // allowed — the only gap required is the travel time.
  for (const l of dayLessons) {
    const lStart = toMinutes(l.startTime);
    const lEnd = lStart + l.durationMinutes;
    const samePupil = opts.pupilId ? l.pupilId === opts.pupilId : false;
    const needed = samePupil ? 0 : GAP_MINUTES;
    if (start < lEnd && end > lStart) {
      return { available: false, reason: "Booked lesson" };
    }
    // This lesson after an existing one.
    if (start >= lEnd) {
      const travel = travelBetween(opts, l.dropoff || l.pickup, opts.pickup || "");
      if (travel > MAX_TRAVEL_MINUTES) {
        return { available: false, reason: `Travel time over ${MAX_TRAVEL_MINUTES} min from previous lesson` };
      }
      const gapNeeded = Math.max(needed, travel);
      if (start - lEnd < gapNeeded) {
        return {
          available: false,
          reason: samePupil ? `Travel time from previous lesson (${travel} min)` : "Needs 30 min between lessons",
        };
      }
    }
    // This lesson before an existing one.
    if (end <= lStart) {
      const travel = travelBetween(opts, opts.dropoff || opts.pickup || "", l.pickup);
      if (travel > MAX_TRAVEL_MINUTES) {
        return { available: false, reason: `Travel time over ${MAX_TRAVEL_MINUTES} min to next lesson` };
      }
      const gapNeeded = Math.max(needed, travel);
      if (lStart - end < gapNeeded) {
        return {
          available: false,
          reason: samePupil ? `Travel time to next lesson (${travel} min)` : "Needs 30 min between lessons",
        };
      }
    }
  }
  return { available: true };
}

export async function getAvailability(days = 14, opts: AvailabilityOptions = {}): Promise<AvailabilitySlot[]> {
  const duration = opts.durationMinutes || 60;
  const today = new Date();
  const startIso = today.toISOString().slice(0, 10);
  const endIso = dateAddDays(startIso, days - 1);
  const shifts = await getWorkShifts(startIso, endIso);
  const allLessons = opts.lessons ?? (await getLessons());
  const allBlocks = opts.blocks ?? (await getBlockedTimes());
  const travelMinutes = opts.travelMinutes ?? (await prepareTravelMinutes(opts, allLessons));
  const slotOpts: AvailabilityOptions = { ...opts, travelMinutes };
  const slots: AvailabilitySlot[] = [];
  for (let d = 0; d < days; d++) {
    const date = new Date(today);
    date.setDate(today.getDate() + d);
    const iso = date.toISOString().slice(0, 10);
    // Sundays included — Mark is available seven days a week.
    const dayLessons = allLessons
      .filter((l) => l.date === iso && l.status === "booked" && l.id !== opts.excludeLessonId)
      .sort((a, b) => toMinutes(a.startTime) - toMinutes(b.startTime));
    const dayShifts = shiftsForDate(iso, shifts);
    const dayBlocks = blocksForDate(iso, allBlocks);

    for (let start = TEACHING_START_MINUTES; start <= TEACHING_LAST_START_MINUTES; start += 30) {
      const end = start + duration;
      const check = checkSlot(start, duration, dayLessons, dayShifts, slotOpts, dayBlocks);
      slots.push({ date: iso, startTime: toTime(start), endTime: toTime(end), available: check.available, reason: check.reason });
    }
  }
  return slots;
}

export async function getDemoAvailability(days = 14, opts: AvailabilityOptions = {}): Promise<AvailabilitySlot[]> {
  return getAvailability(days, opts);
}

export type { Lesson };
