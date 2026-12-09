"use client";

import type { Lesson } from "../lib/types";
import { googleCalendarLink } from "../lib/calendar";

/** Add a booked lesson to Google / iCloud / Outlook via .ics or Google Calendar. */
export default function AddToCalendar({ lesson }: { lesson: Lesson }) {
  return (
    <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
      <a href={`/api/calendar/ics?id=${lesson.id}`} download={`${lesson.date}-driving-lesson.ics`}>
        <button type="button" className="secondary">Download .ics (Apple / iCloud / Outlook)</button>
      </a>
      <a href={googleCalendarLink(lesson)} target="_blank" rel="noreferrer">
        <button type="button" className="secondary">Add to Google Calendar</button>
      </a>
    </div>
  );
}
