"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import type { Lesson } from "../../lib/types";
import { formatDateShort } from "../../lib/calendar";
import AddToCalendar from "../../components/AddToCalendar";
import {
  readSession,
  SESSION_CHANGED_EVENT,
  type ClientSession,
} from "../../lib/client-session";

export default function DashboardPage() {
  const [lessons, setLessons] = useState<Lesson[]>([]);
  const [session, setSession] = useState<ClientSession | null>(null);
  const [message, setMessage] = useState("");
  const [amendingId, setAmendingId] = useState<string | null>(null);
  const [amendDate, setAmendDate] = useState("");
  const [amendTime, setAmendTime] = useState("");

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
    let stopped = false;
    // Pupils see only their own lessons; the instructor sees all.
    const q = session?.id
      ? `?pupilId=${encodeURIComponent(session.id)}&role=${encodeURIComponent(session.role || "")}`
      : "";
    const load = () => fetch(`/api/bookings${q}`).then((r) => r.json()).then((d) => { if (!stopped) setLessons(d.lessons || []); }).catch(() => {});
    load();
    // A lesson paid by card is created by Stripe's webhook, which
    // can land a few seconds after the pupil returns from checkout
    // — keep refreshing for the first 30 seconds so a just-paid
    // lesson appears without the pupil having to reload, and
    // refresh again whenever the tab is returned to.
    const timer = setInterval(load, 5000);
    const stopTimer = setTimeout(() => clearInterval(timer), 30000);
    const onVisible = () => { if (document.visibilityState === "visible") load(); };
    window.addEventListener("focus", onVisible);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      stopped = true;
      clearInterval(timer);
      clearTimeout(stopTimer);
      window.removeEventListener("focus", onVisible);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [session?.id, session?.role]);

  async function cancel(id: string) {
    const res = await fetch("/api/bookings", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id, status: "cancelled", pupilId: session?.id, role: session?.role }) });
    const data = await res.json();
    if (res.ok) { setLessons(data.lessons || lessons.filter((l) => l.id !== id)); setMessage("Lesson cancelled."); }
    else setMessage(data.error || "Could not cancel.");
  }

  async function patchLesson(id: string, patch: { status?: "completed"; paymentStatus?: "paid" }, doneMessage: string) {
    const res = await fetch("/api/bookings", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id, ...patch, pupilId: session?.id, role: session?.role }) });
    const data = await res.json();
    if (res.ok) { setLessons(data.lessons || []); setMessage(doneMessage); }
    else setMessage(data.error || "Could not update that lesson.");
  }

  async function markDone(id: string) {
    await patchLesson(id, { status: "completed" }, "Lesson marked as done.");
  }

  async function cashReceived(id: string) {
    await patchLesson(id, { paymentStatus: "paid" }, "Cash received — marked as paid.");
  }

  function startAmend(lesson: Lesson) {
    setAmendingId(lesson.id);
    setAmendDate(lesson.date);
    setAmendTime(lesson.startTime);
    setMessage("");
  }

  async function saveAmend(id: string) {
    if (!amendDate || !amendTime) return;
    const res = await fetch("/api/bookings", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id, date: amendDate, startTime: amendTime, pupilId: session?.id, role: session?.role }) });
    const data = await res.json();
    if (res.ok) { setLessons(data.lessons || []); setMessage("Lesson amended."); setAmendingId(null); }
    else setMessage(data.error || "Could not amend.");
  }

  return (
    <div>
      <h1>Dashboard</h1>
      {session?.role === "instructor" ? (
        <p><Link href="/schedule">Schedule</Link> · <Link href="/pupils">Pupils</Link> · <Link href="/messages">Messages</Link> · <Link href="/settings">Settings &amp; delete account</Link></p>
      ) : (
        <p><Link href="/book">Book a lesson</Link> · <Link href="/progress">My progress</Link> · <Link href="/hours">My hours</Link> · <Link href="/messages">Messages</Link> · <Link href="/licence">Licence</Link> · <Link href="/settings">Settings &amp; delete account</Link></p>
      )}
      {message && <p>{message}</p>}
      {lessons.length === 0 && <p className="card">No lessons yet — <Link href="/book">book your first lesson</Link>.</p>}
      {lessons.map((lesson) => (
        <div key={lesson.id} className="card">
          <h2>{formatDateShort(lesson.date)} at {lesson.startTime} — {lesson.isTest ? "Driving test (3 hrs blocked)" : `${lesson.durationMinutes} min`} — {lesson.status === "completed" ? "Done" : lesson.status}</h2>
          <p>Pupil: {lesson.pupilName}{lesson.ownCar ? " · Pupil's own car" : ""} · Pickup: {lesson.pickup}{lesson.dropoff ? ` · Drop-off: ${lesson.dropoff}` : ""} · {lesson.paymentMethod === "free" ? "Free — no payment" : lesson.paymentMethod === "block" ? (lesson.priceGbp > 0 ? `Part block hours · £${lesson.priceGbp} ${lesson.paymentStatus === "paid" ? "paid" : "cash due"}` : "From block hours") : `£${lesson.priceGbp} · ${lesson.paymentMethod === "cash" ? (lesson.paymentStatus === "paid" ? "Cash received" : "Cash due") : "Paid by card"}`}</p>
          <AddToCalendar lesson={lesson} />
          {lesson.status === "completed" ? (
            <p style={{ marginTop: 12 }} className="muted">Done — this lesson counts towards the pupil&apos;s hours done.</p>
          ) : amendingId === lesson.id ? (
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
    </div>
  );
}
