"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import type { Lesson } from "../../lib/types";
import AddToCalendar from "../../components/AddToCalendar";

export default function DashboardPage() {
  const [lessons, setLessons] = useState<Lesson[]>([]);
  const [message, setMessage] = useState("");

  useEffect(() => { fetch("/api/bookings").then((r) => r.json()).then((d) => setLessons(d.lessons || [])); }, []);

  async function cancel(id: string) {
    const res = await fetch("/api/bookings", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id, status: "cancelled" }) });
    const data = await res.json();
    if (res.ok) { setLessons(data.lessons || lessons.filter((l) => l.id !== id)); setMessage("Lesson cancelled."); }
    else setMessage(data.error || "Could not cancel.");
  }

  async function amend(id: string) {
    const date = prompt("New date (YYYY-MM-DD)?", "2026-12-10");
    const startTime = prompt("New start time (HH:MM)?", "10:00");
    if (!date || !startTime) return;
    const res = await fetch("/api/bookings", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id, date, startTime }) });
    const data = await res.json();
    if (res.ok) { setLessons(data.lessons || []); setMessage("Lesson amended."); }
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
          <p>Pupil: {lesson.pupilName} · Pickup: {lesson.pickup}{lesson.dropoff ? ` · Drop-off: ${lesson.dropoff}` : ""} · £{lesson.priceGbp} · {lesson.paymentMethod === "cash" ? "Cash due" : "Paid by card"}</p>
          <AddToCalendar lesson={lesson} />
          <p style={{ marginTop: 12 }}>
            <button type="button" className="secondary" onClick={() => amend(lesson.id)}>Amend</button>{" "}
            <button type="button" className="danger" onClick={() => cancel(lesson.id)}>Cancel lesson</button>
          </p>
        </div>
      ))}
    </div>
  );
}
