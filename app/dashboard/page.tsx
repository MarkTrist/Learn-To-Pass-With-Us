"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import type { Lesson } from "../../lib/types";
import AddToCalendar from "../../components/AddToCalendar";

export default function DashboardPage() {
  const [lessons, setLessons] = useState<Lesson[]>([]);
  const [message, setMessage] = useState("");
  const [amendingId, setAmendingId] = useState<string | null>(null);
  const [amendDate, setAmendDate] = useState("");
  const [amendTime, setAmendTime] = useState("");

  useEffect(() => {
    let stopped = false;
    // Pupils see only their own lessons; the instructor sees all.
    // The signed-in user comes from the demo session in localStorage.
    const session = (() => {
      try { return JSON.parse(localStorage.getItem("ltpwu-demo-session") || "null"); } catch { return null; }
    })();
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
  }, []);

  async function cancel(id: string) {
    const session = (() => {
      try { return JSON.parse(localStorage.getItem("ltpwu-demo-session") || "null"); } catch { return null; }
    })();
    const res = await fetch("/api/bookings", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id, status: "cancelled", pupilId: session?.id, role: session?.role }) });
    const data = await res.json();
    if (res.ok) { setLessons(data.lessons || lessons.filter((l) => l.id !== id)); setMessage("Lesson cancelled."); }
    else setMessage(data.error || "Could not cancel.");
  }

  function startAmend(lesson: Lesson) {
    setAmendingId(lesson.id);
    setAmendDate(lesson.date);
    setAmendTime(lesson.startTime);
    setMessage("");
  }

  async function saveAmend(id: string) {
    if (!amendDate || !amendTime) return;
    const session = (() => {
      try { return JSON.parse(localStorage.getItem("ltpwu-demo-session") || "null"); } catch { return null; }
    })();
    const res = await fetch("/api/bookings", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id, date: amendDate, startTime: amendTime, pupilId: session?.id, role: session?.role }) });
    const data = await res.json();
    if (res.ok) { setLessons(data.lessons || []); setMessage("Lesson amended."); setAmendingId(null); }
    else setMessage(data.error || "Could not amend.");
  }

  return (
    <div>
      <h1>Dashboard</h1>
      <p><Link href="/book">Book a lesson</Link> · <Link href="/progress">My progress</Link> · <Link href="/messages">Messages</Link> · <Link href="/licence">Licence</Link> · <Link href="/pricing">Pupil pricing (instructor)</Link> · <Link href="/settings">Settings &amp; delete account</Link></p>
      {message && <p>{message}</p>}
      {lessons.length === 0 && <p className="card">No lessons yet — <Link href="/book">book your first lesson</Link>.</p>}
      {lessons.map((lesson) => (
        <div key={lesson.id} className="card">
          <h2>{lesson.date} at {lesson.startTime} — {lesson.durationMinutes} min — {lesson.status}</h2>
          <p>Pupil: {lesson.pupilName} · Pickup: {lesson.pickup}{lesson.dropoff ? ` · Drop-off: ${lesson.dropoff}` : ""} · {lesson.paymentMethod === "free" ? "Free — no payment" : `£${lesson.priceGbp} · ${lesson.paymentMethod === "cash" ? "Cash due" : "Paid by card"}`}</p>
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
            </p>
          )}
        </div>
      ))}
    </div>
  );
}
