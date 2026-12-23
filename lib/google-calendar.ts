import { google } from "googleapis";
import type { calendar_v3 } from "googleapis";
import type { Lesson } from "./types";
import type { WorkShift } from "./availability";
import { getInstructorStatus } from "./data";
import { classifyRotaSummary } from "./rota";

/**
 * Live Google Calendars — Connecteam rota (read) and the booked-lessons
 * calendar (write). See README "Google Calendar / Connecteam".
 *
 * Auth is a Google Cloud service account. Its JSON key is stored in
 * Vercel as GOOGLE_SERVICE_ACCOUNT_KEY — the whole JSON object pasted
 * as a single-line string (NOT a file path, NOT base64). The
 * Connecteam calendar is shared with the service account's email
 * read-only ("See all event details"); the booked-lessons calendar
 * is shared with it with "Make changes to events".
 *
 * Nothing here throws at import time and nothing connects until a
 * function is actually called, so `npm run build` passes with no
 * Google env vars set. When the vars are absent or the key does not
 * parse, isLiveCalendarConfigured() / isBookedLessonsConfigured()
 * return false and callers fall back (availability uses the demo
 * rota; bookings simply skip the calendar write). Calendar writes
 * are best-effort — a failed write is logged, never a failed booking.
 */

const CALENDAR_SCOPE = "https://www.googleapis.com/auth/calendar";
const LONDON_TZ = "Europe/London";

interface ServiceAccountKey {
  client_email?: string;
  private_key?: string;
  [key: string]: unknown;
}

/** Parse GOOGLE_SERVICE_ACCOUNT_KEY once, lazily. Null when absent/invalid. */
let parsedKey: ServiceAccountKey | null | undefined;
function getServiceAccountKey(): ServiceAccountKey | null {
  if (parsedKey !== undefined) return parsedKey;
  parsedKey = null;
  const raw = process.env.GOOGLE_SERVICE_ACCOUNT_KEY;
  if (raw && raw.trim()) {
    try {
      const parsed = JSON.parse(raw.trim()) as ServiceAccountKey;
      if (parsed.client_email && parsed.private_key) parsedKey = parsed;
    } catch {
      // Invalid JSON — treated as "not configured" (see below).
      parsedKey = null;
    }
  }
  return parsedKey;
}

/** True when the rota calendar + a usable service-account key are set. */
export function isLiveCalendarConfigured(): boolean {
  return Boolean(process.env.GOOGLE_CALENDAR_ID) && getServiceAccountKey() !== null;
}

/** True when the booked-lessons calendar + a usable key are set. */
export function isBookedLessonsConfigured(): boolean {
  return Boolean(process.env.BOOKED_LESSONS_CALENDAR_ID) && getServiceAccountKey() !== null;
}

let calendarClient: calendar_v3.Calendar | null | undefined;
function getCalendarClient(): calendar_v3.Calendar | null {
  if (calendarClient !== undefined) return calendarClient;
  calendarClient = null;
  const key = getServiceAccountKey();
  if (key?.client_email && key?.private_key) {
    const auth = new google.auth.GoogleAuth({
      credentials: { client_email: key.client_email, private_key: key.private_key },
      scopes: [CALENDAR_SCOPE],
    });
    calendarClient = google.calendar({ version: "v3", auth });
  }
  return calendarClient;
}

function dateAddDays(iso: string, days: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** Local date (YYYY-MM-DD) and minutes-from-midnight in Europe/London for an instant. */
function londonParts(instantMs: number): { date: string; minutes: number } {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: LONDON_TZ,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date(instantMs));
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "00";
  return {
    date: `${get("year")}-${get("month")}-${get("day")}`,
    minutes: Number(get("hour")) * 60 + Number(get("minute")),
  };
}

/**
 * Read Mark's work shifts from the Connecteam calendar for a date
 * range (inclusive). All-day events and events without start/end
 * times are skipped. An event that starts the day before the range
 * but runs into it (e.g. an overnight shift) is included — the
 * range is widened by one day on each side for that reason.
 * Throws a clear error naming the calendar/API on failure; callers
 * decide the fallback (see lib/availability.ts getWorkShifts).
 */
async function fetchCalendarEntries(
  calendarId: string,
  startDate: string,
  endDate: string,
): Promise<WorkShift[]> {
  const calendar = getCalendarClient();
  if (!calendar) {
    throw new Error(
      "Live calendar is not configured — set GOOGLE_CALENDAR_ID and GOOGLE_SERVICE_ACCOUNT_KEY (see README).",
    );
  }
  let res;
  try {
    res = await calendar.events.list({
      calendarId,
      timeMin: `${dateAddDays(startDate, -1)}T00:00:00Z`,
      timeMax: `${dateAddDays(endDate, 1)}T00:00:00Z`,
      singleEvents: true,
      orderBy: "startTime",
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    throw new Error(`Google Calendar events.list failed for calendar ${calendarId}: ${message}`);
  }

  const shifts: WorkShift[] = [];
  for (const event of res.data.items ?? []) {
    const summary = event.summary || "Work";
    const kind = classifyRotaSummary(summary);
    // All-day events are not shifts. A clear all-day Rest Day /
    // Holiday entry still counts — it can open the day for
    // lessons (see lib/availability.ts) — and an all-day
    // leave/sickness entry is recorded so it can never open the
    // day. Other all-day entries are ignored, as before.
    if (!event.start?.dateTime || !event.end?.dateTime) {
      if (event.start?.date && kind !== "shift") {
        const endDate = event.end?.date || event.start.date;
        let date = event.start.date;
        // All-day end date is exclusive in Google Calendar.
        while (date < endDate) {
          shifts.push({ date, startMinutes: 0, endMinutes: 24 * 60, summary, kind });
          date = dateAddDays(date, 1);
        }
      }
      continue;
    }
    const startMs = Date.parse(event.start.dateTime);
    const endMs = Date.parse(event.end.dateTime);
    if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs <= startMs) continue;
    const start = londonParts(startMs);
    const durationMinutes = Math.round((endMs - startMs) / 60000);
    shifts.push({
      date: start.date,
      startMinutes: start.minutes,
      // May exceed 1440 for a shift running past midnight — the
      // same convention as the demo rota in lib/availability.ts.
      endMinutes: start.minutes + durationMinutes,
      summary,
      kind,
    });
  }
  return shifts;
}

/**
 * Read Mark's rota from BOTH calendars for a date range
 * (inclusive): Connecteam (GOOGLE_CALENDAR_ID — shifts) and,
 * when STARLINE_CALENDAR_ID is set, the Starline calendar
 * (all-day Rest Day / Holiday / Bank Holiday entries). Both
 * calendars must be shared with the service account.
 *
 * Failure behaviour differs deliberately:
 * - Connecteam unreadable: THROWS. Callers fail safe (no slots /
 *   refuse booking) rather than guess.
 * - Starline unreadable (e.g. not shared with the service
 *   account yet): logged and ignored. That can only close rest
 *   days, never open a day Mark has not offered — and Mark can
 *   still open days by hand on his Schedule page.
 */
export async function fetchWorkShifts(startDate: string, endDate: string): Promise<WorkShift[]> {
  const connecteamId = process.env.GOOGLE_CALENDAR_ID;
  if (!connecteamId || !getCalendarClient()) {
    throw new Error(
      "Live calendar is not configured — set GOOGLE_CALENDAR_ID and GOOGLE_SERVICE_ACCOUNT_KEY (see README).",
    );
  }
  const entries = await fetchCalendarEntries(connecteamId, startDate, endDate);
  const starlineId = process.env.STARLINE_CALENDAR_ID;
  if (starlineId && starlineId !== connecteamId) {
    try {
      entries.push(...(await fetchCalendarEntries(starlineId, startDate, endDate)));
    } catch (err) {
      console.warn(
        "[google-calendar] Starline calendar read failed (rest days will stay closed until it is shared with the service account):",
        err instanceof Error ? err.message : err,
      );
    }
  }
  return entries;
}

/** Add minutes to a wall-clock date+time (may roll past midnight). */
function addMinutes(date: string, startTime: string, durationMinutes: number): { date: string; time: string } {
  const [h, m] = startTime.split(":").map(Number);
  const total = h * 60 + (m || 0) + durationMinutes;
  const days = Math.floor(total / 1440);
  const mins = total % 1440;
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return {
    date: d.toISOString().slice(0, 10),
    time: `${String(Math.floor(mins / 60)).padStart(2, "0")}:${String(mins % 60).padStart(2, "0")}`,
  };
}

/**
 * Build the calendar event for a lesson. When the instructor status is
 * "free" (lessons free while Mark trains, no trainee licence held) the
 * event says so instead of showing a price — a pupil must never see a
 * charge for a lesson that is free.
 */
async function lessonEventBody(lesson: Lesson): Promise<calendar_v3.Schema$Event> {
  // dateTime with no offset + timeZone means "local time in London"
  // — the lesson's date/startTime are already London wall-clock
  // times, so they are passed through unchanged (no UTC conversion,
  // which would be wrong in BST).
  const end = addMinutes(lesson.date, lesson.startTime, lesson.durationMinutes);
  const payment =
    lesson.paymentMethod === "cash"
      ? "Cash due on the day"
      : lesson.paymentMethod === "block"
        ? "Booked against a block of lessons"
        : "Paid by card";
  let status: string;
  try {
    status = await getInstructorStatus();
  } catch {
    // Best-effort calendar write: if the status read fails, fall back
    // to showing the stored price rather than failing the booking.
    status = "adi";
  }
  const priceLine =
    status === "free"
      ? lesson.paymentMethod === "block"
        ? "Price: Free — booked against a block of lessons (no payment taken while your instructor trains)"
        : "Price: Free — no payment taken while your instructor trains"
      : lesson.paymentMethod === "block"
        ? lesson.priceGbp > 0
          ? `Price: £${lesson.priceGbp} ${lesson.paymentStatus === "paid" ? "paid" : "cash due on the day"} — rest from their block hours`
          : `Price: ${payment} (hours drawn from their block)`
        : `Price: £${lesson.priceGbp} — ${payment}`;
  // Navigation links for the instructor: Google Calendar
  // linkifies URLs in the description, so each address gets a
  // Google Maps and a Waze link that opens directions to exactly
  // the address the pupil entered. The pickup is also the event
  // location, which Calendar itself turns into a map link.
  const mapsLink = (address: string) =>
    `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}`;
  const wazeLink = (address: string) =>
    `https://waze.com/ul?q=${encodeURIComponent(address)}&navigate=yes`;
  const dropoff = lesson.dropoff || lesson.pickup;
  return {
    summary: `${lesson.isTest ? "Driving test" : "Driving lesson"} — ${lesson.pupilName}${lesson.ownCar ? " (pupil's own car)" : ""}`,
    location: lesson.pickup,
    description:
      `Pupil: ${lesson.pupilName}\n` +
      `Pickup: ${lesson.pickup}\n` +
      `Google Maps: ${mapsLink(lesson.pickup)}\n` +
      `Waze: ${wazeLink(lesson.pickup)}\n` +
      `Drop-off: ${dropoff}\n` +
      (dropoff !== lesson.pickup
        ? `Google Maps: ${mapsLink(dropoff)}\nWaze: ${wazeLink(dropoff)}\n`
        : "") +
      priceLine +
      (lesson.notes ? `\nNotes: ${lesson.notes}` : ""),
    start: { dateTime: `${lesson.date}T${lesson.startTime}:00`, timeZone: LONDON_TZ },
    end: { dateTime: `${end.date}T${end.time}:00`, timeZone: LONDON_TZ },
    extendedProperties: { private: { lessonId: lesson.id } },
  };
}

/**
 * Create the event for a booked lesson on the booked-lessons
 * calendar. Returns the Google event id. Throws on failure —
 * callers treat this as best-effort (see lib/bookings.ts).
 */
export async function createBookedLessonEvent(lesson: Lesson): Promise<string> {
  const calendar = getCalendarClient();
  const calendarId = process.env.BOOKED_LESSONS_CALENDAR_ID;
  if (!calendar || !calendarId) {
    throw new Error(
      "Booked-lessons calendar is not configured — set BOOKED_LESSONS_CALENDAR_ID and GOOGLE_SERVICE_ACCOUNT_KEY (see README).",
    );
  }
  let res;
  try {
    res = await calendar.events.insert({ calendarId, requestBody: await lessonEventBody(lesson) });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    throw new Error(`Google Calendar events.insert failed for calendar ${calendarId}: ${message}`);
  }
  if (!res.data.id) throw new Error("Google Calendar did not return an event id for the booked lesson.");
  return res.data.id;
}

/** Update the calendar event for an amended lesson. Throws on failure. */
export async function updateBookedLessonEvent(googleEventId: string, lesson: Lesson): Promise<void> {
  const calendar = getCalendarClient();
  const calendarId = process.env.BOOKED_LESSONS_CALENDAR_ID;
  if (!calendar || !calendarId) {
    throw new Error(
      "Booked-lessons calendar is not configured — set BOOKED_LESSONS_CALENDAR_ID and GOOGLE_SERVICE_ACCOUNT_KEY (see README).",
    );
  }
  try {
    await calendar.events.update({
      calendarId,
      eventId: googleEventId,
      requestBody: await lessonEventBody(lesson),
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    throw new Error(`Google Calendar events.update failed for calendar ${calendarId}: ${message}`);
  }
}

/**
 * Delete the calendar event for a cancelled lesson. A 404 (event
 * already gone) is treated as success. Throws on other failures.
 */
export async function deleteBookedLessonEvent(googleEventId: string): Promise<void> {
  const calendar = getCalendarClient();
  const calendarId = process.env.BOOKED_LESSONS_CALENDAR_ID;
  if (!calendar || !calendarId) {
    throw new Error(
      "Booked-lessons calendar is not configured — set BOOKED_LESSONS_CALENDAR_ID and GOOGLE_SERVICE_ACCOUNT_KEY (see README).",
    );
  }
  try {
    await calendar.events.delete({ calendarId, eventId: googleEventId });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    // Google returns 404 when the event is already deleted — that
    // is the outcome we wanted anyway.
    if (message.includes("404") || message.toLowerCase().includes("not found")) return;
    throw new Error(`Google Calendar events.delete failed for calendar ${calendarId}: ${message}`);
  }
}
