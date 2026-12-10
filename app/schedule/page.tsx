import { getLessons } from "../../lib/data";
import type { Lesson } from "../../lib/types";
import AddToCalendar from "../../components/AddToCalendar";

// Lessons change on every booking, so this page must render fresh on
// each request instead of being prerendered once at build time.
export const dynamic = "force-dynamic";

export default async function SchedulePage() {
  // Lessons now come from Postgres, so every server copy sees the
  // same bookings. If the database is not reachable, show a clear
  // message instead of failing the page.
  let lessons: Lesson[] = [];
  let loadError = false;
  try {
    lessons = await getLessons();
  } catch {
    loadError = true;
  }
  const upcoming = lessons.filter((l) => l.status === "booked").sort((a, b) => `${a.date} ${a.startTime}`.localeCompare(`${b.date} ${b.startTime}`));
  return (
    <div>
      <h1>Schedule</h1>
      <p className="muted">Booked lessons, in date order. Instructors see all pupils; pupils see their own lessons (enforced in the API in production).</p>
      {loadError && <p className="card">The schedule could not be loaded right now — the database is not reachable. Please try again in a moment.</p>}
      {!loadError && upcoming.length === 0 && <p>No lessons booked yet.</p>}
      {upcoming.map((lesson) => (
        <div key={lesson.id} className="card">
          <h2>{lesson.date} at {lesson.startTime} — {lesson.durationMinutes} minutes</h2>
          <p>Pupil: {lesson.pupilName} · Pickup: {lesson.pickup}</p>
          <p>Payment: {lesson.paymentMethod === "cash" ? "Cash due on the day" : "Paid by card"} · £{lesson.priceGbp}</p>
          {lesson.notes && <p className="muted">{lesson.notes}</p>}
          <AddToCalendar lesson={lesson} />
        </div>
      ))}
      <p className="muted">Booked lessons are also written to a separate Google Calendar — see README &ldquo;Booked-lessons calendar&rdquo; (BOOKED_LESSONS_CALENDAR_ID).</p>
    </div>
  );
}
