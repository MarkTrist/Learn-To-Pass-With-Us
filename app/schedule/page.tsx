"use client";

import { useEffect, useState } from "react";
import type { Lesson } from "../../lib/types";
import { formatDateShort } from "../../lib/calendar";
import AddToCalendar from "../../components/AddToCalendar";
import {
  readSession,
  SESSION_CHANGED_EVENT,
  type ClientSession,
} from "../../lib/client-session";

// Lessons change on every booking, so this page must render fresh on
// each request instead of being prerendered once at build time.
export const dynamic = "force-dynamic";

/**
 * Schedule page — loads its lessons client-side from GET /api/bookings,
 * the same way the dashboard does.
 *
 * The page used to read Postgres directly in a server component, but
 * live that read kept returning only the lesson that existed when the
 * site was deployed: new bookings showed on the dashboard and in the
 * /api/bookings JSON, but never on /schedule. Loading from the API
 * route (a route handler, which demonstrably returns fresh data)
 * fixes that. The UI is unchanged.
 */
export default function SchedulePage() {
  const [lessons, setLessons] = useState<Lesson[]>([]);
  const [session, setSession] = useState<ClientSession | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);

  // The signed-in user comes from the client session (localStorage).
  // It can change without a reload — e.g. SessionSync replacing a
  // stale record after a Google sign-in — so listen for the event
  // and re-read it, which re-runs the lesson load below.
  useEffect(() => {
    setSession(readSession());
    const onChange = () => setSession(readSession());
    window.addEventListener(SESSION_CHANGED_EVENT, onChange);
    return () => window.removeEventListener(SESSION_CHANGED_EVENT, onChange);
  }, []);

  useEffect(() => {
    // Pupils see only their own lessons; the instructor sees all.
    setLoading(true);
    setLoadError(false);
    const q = session?.id
      ? `?pupilId=${encodeURIComponent(session.id)}&role=${encodeURIComponent(session.role || "")}`
      : "";
    fetch(`/api/bookings${q}`)
      .then((r) => {
        if (!r.ok) throw new Error("Could not load the schedule.");
        return r.json();
      })
      .then((d) => setLessons(d.lessons || []))
      .catch(() => setLoadError(true))
      .finally(() => setLoading(false));
  }, [session?.id, session?.role]);

  const upcoming = lessons
    .filter((l) => l.status === "booked")
    .sort((a, b) => `${a.date} ${a.startTime}`.localeCompare(`${b.date} ${b.startTime}`));

  return (
    <div>
      <h1>Schedule</h1>
      <p className="muted">Booked lessons, in date order. Instructors see all pupils; pupils see their own lessons.</p>
      {loading && <p className="card">Loading schedule…</p>}
      {!loading && loadError && <p className="card">The schedule could not be loaded right now — the database is not reachable. Please try again in a moment.</p>}
      {!loading && !loadError && upcoming.length === 0 && <p>No lessons booked yet.</p>}
      {!loading && !loadError && upcoming.map((lesson) => (
        <div key={lesson.id} className="card">
          <h2>{formatDateShort(lesson.date)} at {lesson.startTime} — {lesson.durationMinutes} minutes</h2>
          <p>Pupil: {lesson.pupilName} · Pickup: {lesson.pickup}</p>
          <p>Payment: {lesson.paymentMethod === "free" ? "Free — no payment" : lesson.paymentMethod === "block" ? "Paid from a block of lessons" : `${lesson.paymentMethod === "cash" ? "Cash due on the day" : "Paid by card"} · £${lesson.priceGbp}`}</p>
          {lesson.notes && <p className="muted">{lesson.notes}</p>}
          <AddToCalendar lesson={lesson} />
        </div>
      ))}
      <p className="muted">Booked lessons are also written to a separate Google Calendar — see README &ldquo;Booked-lessons calendar&rdquo; (BOOKED_LESSONS_CALENDAR_ID).</p>
    </div>
  );
}
