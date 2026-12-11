import type { Lesson } from "./types";

/** Format an ISO date (YYYY-MM-DD) as DD-MM-YYYY, e.g. 13-12-2026.
 * Reorders the string rather than parsing a Date, so the day can
 * never shift across a timezone. Falls back to the input if it
 * is not in YYYY-MM-DD shape. */
export function formatDateShort(iso: string): string {
  const [y, m, d] = iso.split("-");
  return y && m && d ? `${d}-${m}-${y}` : iso;
}

/** Format an ISO date + HH:MM into an iCalendar UTC timestamp. */
function toIcsDate(date: string, time: string) {
  const [y, m, d] = date.split("-").map(Number);
  const [hh, mm] = time.split(":").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d, hh, mm));
  return dt.toISOString().replace(/[-:]/g, "").split(".")[0] + "Z";
}

function addMinutes(date: string, time: string, minutes: number) {
  const [y, m, d] = date.split("-").map(Number);
  const [hh, mm] = time.split(":").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d, hh, mm + minutes));
  return dt.toISOString().replace(/[-:]/g, "").split(".")[0] + "Z";
}

/** Build an .ics file body for one lesson. Works with Google, iCloud, Outlook, Apple Calendar. */
export function lessonToIcs(lesson: Lesson): string {
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Learn To Pass With Us//Driving Lesson//EN",
    "BEGIN:VEVENT",
    `UID:${lesson.id}@learntopasswithus`,
    `DTSTAMP:${toIcsDate(lesson.date, lesson.startTime)}`,
    `DTSTART:${toIcsDate(lesson.date, lesson.startTime)}`,
    `DTEND:${addMinutes(lesson.date, lesson.startTime, lesson.durationMinutes)}`,
    `SUMMARY:Driving lesson — Learn To Pass With Us`,
    `DESCRIPTION:Driving lesson with Mark. Pickup: ${lesson.pickup}. Payment: ${lesson.paymentMethod === "cash" ? "Cash on the day" : "Paid by card"}.`,
    `LOCATION:${lesson.pickup}`,
    "END:VEVENT",
    "END:VCALENDAR",
  ];
  return lines.join("\r\n");
}

/** Google Calendar "add event" link for one lesson (no auth needed to open it). */
export function googleCalendarLink(lesson: Lesson): string {
  const start = toIcsDate(lesson.date, lesson.startTime);
  const end = addMinutes(lesson.date, lesson.startTime, lesson.durationMinutes);
  const params = new URLSearchParams({
    action: "TEMPLATE",
    text: "Driving lesson — Learn To Pass With Us",
    dates: `${start}/${end}`,
    details: `Driving lesson with Mark. Pickup: ${lesson.pickup}.`,
    location: lesson.pickup,
  });
  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}
