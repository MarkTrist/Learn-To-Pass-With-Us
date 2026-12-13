"use client";

import { useEffect, useState } from "react";
import type { BlockedTime, Lesson } from "../../lib/types";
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
 * fixes that.
 *
 * Each booked lesson carries the same Amend / Cancel controls as the
 * dashboard (plus Lesson done / Cash received for the instructor), so
 * a lesson can be managed from here without going via the dashboard.
 * Amending or cancelling also moves or removes the lesson's event in
 * the booked-lessons Google Calendar, server-side.
 */
export default function SchedulePage() {
  const [lessons, setLessons] = useState<Lesson[]>([]);
  const [session, setSession] = useState<ClientSession | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [message, setMessage] = useState("");
  const [amendingId, setAmendingId] = useState<string | null>(null);
  const [amendDate, setAmendDate] = useState("");
  const [amendTime, setAmendTime] = useState("");
  // Blocked-out time (instructor only): holiday, appointments.
  const [blocks, setBlocks] = useState<BlockedTime[]>([]);
  const [blockFrom, setBlockFrom] = useState("");
  const [blockTo, setBlockTo] = useState("");
  const [blockAllDay, setBlockAllDay] = useState(true);
  const [blockStart, setBlockStart] = useState("09:00");
  const [blockEnd, setBlockEnd] = useState("17:00");
  const [blockNote, setBlockNote] = useState("");
  const [blockMessage, setBlockMessage] = useState("");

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

  async function patch(body: Record<string, unknown>, doneMessage: string, failMessage: string) {
    const res = await fetch("/api/bookings", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...body, pupilId: session?.id, role: session?.role }),
    });
    const data = await res.json();
    if (res.ok) {
      setLessons(data.lessons || []);
      setMessage(doneMessage);
      setAmendingId(null);
    } else {
      setMessage(data.error || failMessage);
    }
  }

  function cancel(id: string) {
    return patch({ id, status: "cancelled" }, "Lesson cancelled.", "Could not cancel.");
  }

  function markDone(id: string) {
    return patch({ id, status: "completed" }, "Lesson marked as done.", "Could not update that lesson.");
  }

  function cashReceived(id: string) {
    return patch({ id, paymentStatus: "paid" }, "Cash received — marked as paid.", "Could not update that lesson.");
  }

  function startAmend(lesson: Lesson) {
    setAmendingId(lesson.id);
    setAmendDate(lesson.date);
    setAmendTime(lesson.startTime);
    setMessage("");
  }

  function saveAmend(id: string) {
    if (!amendDate || !amendTime) return;
    return patch({ id, date: amendDate, startTime: amendTime }, "Lesson amended.", "Could not amend.");
  }

  const isInstructor = session?.role === "instructor";

  useEffect(() => {
    if (!isInstructor) return;
    fetch("/api/blocks")
      .then((r) => r.json())
      .then((d) => setBlocks(d.blocks || []))
      .catch(() => {});
  }, [isInstructor]);

  async function createBlock() {
    if (!blockFrom) {
      setBlockMessage("Choose a date to block out.");
      return;
    }
    const res = await fetch("/api/blocks", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        dateFrom: blockFrom,
        dateTo: blockAllDay ? blockTo || blockFrom : blockFrom,
        startTime: blockAllDay ? undefined : blockStart,
        endTime: blockAllDay ? undefined : blockEnd,
        note: blockNote || undefined,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setBlockMessage(data.error || "Could not block that time.");
      return;
    }
    setBlocks((prev) => [...prev, data.block].sort((a, b) => a.dateFrom.localeCompare(b.dateFrom)));
    setBlockNote("");
    if (data.clashes && data.clashes.length > 0) {
      const list = data.clashes
        .map((c: { pupilName: string; date: string; startTime: string }) =>
          `${c.pupilName}, ${formatDateShort(c.date)} at ${c.startTime}`)
        .join("; ");
      setBlockMessage(
        `Blocked. Heads up: ${data.clashes.length} lesson${data.clashes.length === 1 ? "" : "s"} already booked in that time (${list}) — they stay booked unless you cancel or amend them above.`,
      );
    } else {
      setBlockMessage("Blocked — no lessons can be booked in that time.");
    }
  }

  async function removeBlock(id: string) {
    const res = await fetch("/api/blocks", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id }),
    });
    if (res.ok) {
      setBlocks((prev) => prev.filter((b) => b.id !== id));
      setBlockMessage("Block removed — that time can be booked again.");
    } else {
      const data = await res.json().catch(() => ({}));
      setBlockMessage(data.error || "Could not remove that block.");
    }
  }

  const todayIso = new Date().toLocaleDateString("en-CA");
  const upcomingBlocks = blocks.filter((b) => b.dateTo >= todayIso);

  const upcoming = lessons
    .filter((l) => l.status === "booked")
    .sort((a, b) => `${a.date} ${a.startTime}`.localeCompare(`${b.date} ${b.startTime}`));

  return (
    <div>
      <h1>Schedule</h1>
      <p className="muted">Booked lessons, in date order. Instructors see all pupils; pupils see their own lessons.</p>
      {message && <p>{message}</p>}
      {loading && <p className="card">Loading schedule…</p>}
      {!loading && loadError && <p className="card">The schedule could not be loaded right now — the database is not reachable. Please try again in a moment.</p>}
      {!loading && !loadError && upcoming.length === 0 && <p>No lessons booked yet.</p>}
      {!loading && !loadError && upcoming.map((lesson) => (
        <div key={lesson.id} className="card">
          <h2>{formatDateShort(lesson.date)} at {lesson.startTime} — {lesson.isTest ? "Driving test — 3 hours blocked" : `${lesson.durationMinutes} minutes`}</h2>
          <p>Pupil: {lesson.pupilName} · Pickup: {lesson.pickup}</p>
          <p>{lesson.ownCar ? "Pupil's own car · " : ""}Payment: {lesson.paymentMethod === "free" ? "Free — no payment" : lesson.paymentMethod === "block" ? (lesson.priceGbp > 0 ? `Part block hours · £${lesson.priceGbp} ${lesson.paymentStatus === "paid" ? "paid" : "cash due on the day"}` : "Booked against a block of lessons") : `${lesson.paymentMethod === "cash" ? "Cash due on the day" : "Paid by card"} · £${lesson.priceGbp}`}</p>
          {lesson.notes && <p className="muted">{lesson.notes}</p>}
          <AddToCalendar lesson={lesson} />
          {amendingId === lesson.id ? (
            <p style={{ marginTop: 12 }}>
              <label>New date <input type="date" value={amendDate} onChange={(e) => setAmendDate(e.target.value)} /></label>{" "}
              <label>New time <input type="time" value={amendTime} onChange={(e) => setAmendTime(e.target.value)} /></label>{" "}
              <button type="button" className="secondary" onClick={() => saveAmend(lesson.id)}>Save new time</button>{" "}
              <button type="button" onClick={() => setAmendingId(null)}>Cancel</button>
            </p>
          ) : (
            <p style={{ marginTop: 12 }}>
              <button type="button" className="secondary" onClick={() => startAmend(lesson)}>Amend</button>{" "}
              <button type="button" className="danger" onClick={() => cancel(lesson.id)}>Cancel lesson</button>
              {session?.role === "instructor" && (
                <>
                  {" "}<button type="button" onClick={() => markDone(lesson.id)}>Lesson done</button>
                  {(lesson.paymentMethod === "cash" || lesson.paymentMethod === "block") && lesson.paymentStatus === "cash-due" && (
                    <>{" "}<button type="button" className="secondary" onClick={() => cashReceived(lesson.id)}>Cash received</button></>
                  )}
                </>
              )}
            </p>
          )}
        </div>
      ))}
      {isInstructor && (
        <div className="card">
          <h2>Block out time</h2>
          <p className="muted">
            Holiday, appointments, days off — no lesson can be booked in blocked time, and
            lessons keep 30 minutes clear either side. Block whole days for a holiday (a date
            range works), or set times for an appointment. Pupils just see those times as
            unavailable; your note stays private.
          </p>
          <p>
            <label>From <input type="date" value={blockFrom} onChange={(e) => { setBlockFrom(e.target.value); setBlockTo(e.target.value); }} /></label>{" "}
            {blockAllDay && (
              <><label>To <input type="date" value={blockTo} onChange={(e) => setBlockTo(e.target.value)} /></label>{" "}</>
            )}
            <label>
              <input type="checkbox" checked={blockAllDay} onChange={(e) => setBlockAllDay(e.target.checked)} /> All day
            </label>
          </p>
          {!blockAllDay && (
            <p>
              <label>Start <input type="time" value={blockStart} onChange={(e) => setBlockStart(e.target.value)} /></label>{" "}
              <label>End <input type="time" value={blockEnd} onChange={(e) => setBlockEnd(e.target.value)} /></label>
            </p>
          )}
          <p>
            <label>Note <input type="text" value={blockNote} onChange={(e) => setBlockNote(e.target.value)} placeholder="e.g. Holiday" /></label>{" "}
            <button type="button" className="secondary" onClick={createBlock}>Block this time</button>
          </p>
          {blockMessage && <p>{blockMessage}</p>}
          {upcomingBlocks.length > 0 && (
            <>
              <h3>Blocked out</h3>
              {upcomingBlocks.map((b) => (
                <p key={b.id}>
                  {b.dateFrom === b.dateTo
                    ? formatDateShort(b.dateFrom)
                    : `${formatDateShort(b.dateFrom)} – ${formatDateShort(b.dateTo)}`}
                  {" · "}
                  {b.startTime && b.endTime ? `${b.startTime}–${b.endTime}` : "All day"}
                  {b.note ? ` · ${b.note}` : ""}{" "}
                  <button type="button" onClick={() => removeBlock(b.id)}>Remove</button>
                </p>
              ))}
            </>
          )}
        </div>
      )}
      <p className="muted">Booked lessons are added automatically to the &ldquo;Learn To Pass With Us – Booked Lessons&rdquo; Google Calendar, and moved or removed there when a lesson is amended or cancelled.</p>
    </div>
  );
}
