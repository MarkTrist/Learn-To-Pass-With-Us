"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import type { AvailabilitySlot } from "../../lib/types";
import { LESSON_DURATIONS } from "../../lib/pricing";

interface DemoSession {
  id?: string;
  name?: string;
  email?: string;
  role?: "pupil" | "instructor";
}

function readSession(): DemoSession | null {
  try {
    const s = JSON.parse(localStorage.getItem("ltpwu-demo-session") || "null");
    return s && typeof s === "object" ? (s as DemoSession) : null;
  } catch {
    return null;
  }
}

export default function BookPage() {
  const [session, setSession] = useState<DemoSession | null>(null);
  const [sessionChecked, setSessionChecked] = useState(false);
  const [isFree, setIsFree] = useState(false);
  const [pickup, setPickup] = useState("");
  const [dropoff, setDropoff] = useState("");
  const [duration, setDuration] = useState(60);
  const [date, setDate] = useState("");
  const [slots, setSlots] = useState<AvailabilitySlot[]>([]);
  const [time, setTime] = useState("");
  const [payment, setPayment] = useState<"stripe" | "cash">("stripe");
  const [message, setMessage] = useState("");
  const [loadingSlots, setLoadingSlots] = useState(false);
  const [slotsReady, setSlotsReady] = useState(false);
  const [showRequest, setShowRequest] = useState(false);
  const [preferredTime, setPreferredTime] = useState("");
  const [requestNote, setRequestNote] = useState("");

  useEffect(() => {
    setSession(readSession());
    setSessionChecked(true);
    fetch("/api/settings")
      .then((r) => r.json())
      .then((d) => setIsFree(d.instructorStatus === "free"))
      .catch(() => setIsFree(false));
  }, []);

  const price = isFree ? 0 : (LESSON_DURATIONS.find((d) => d.minutes === duration)?.priceGbp ?? 40);
  const ready = pickup.trim() && dropoff.trim() && date && !!session?.id;

  // Slots only appear once pickup + drop-off + date are entered, because
  // availability depends on travel time from the previous lesson and
  // to the next one (max 30 min). There is a flat 30 minutes
  // between lessons for different pupils; the same pupil may
  // book back-to-back (e.g. to make a 2-hour or 4-hour block).
  // The pupil id comes from the signed-in pupil, so the
  // back-to-back rule is checked against their own lessons.
  useEffect(() => {
    if (!ready) { setSlots([]); setSlotsReady(false); setTime(""); return; }
    setLoadingSlots(true);
    const q = new URLSearchParams({
      duration: String(duration), pickup: pickup.trim(), dropoff: dropoff.trim(), pupilId: session?.id || "",
    });
    fetch(`/api/availability?${q.toString()}`).then((r) => r.json()).then((d) => {
      const day = (d.slots || []).filter((s: AvailabilitySlot) => s.date === date);
      setSlots(day); setSlotsReady(true); setLoadingSlots(false); setTime("");
    }).catch(() => setLoadingSlots(false));
  }, [pickup, dropoff, duration, date, ready, session?.id]);

  const availableSlots = slots.filter((s) => s.available);

  async function book(e: React.FormEvent) {
    e.preventDefault();
    setMessage("");
    if (!session?.id) {
      setMessage("Please log in as a pupil to book a lesson.");
      return;
    }
    const body = { date, startTime: time, durationMinutes: duration, pickup: pickup.trim(), dropoff: dropoff.trim(), pupilId: session.id, paymentMethod: isFree ? "free" : payment };
    if (!isFree && payment === "stripe") {
      const res = await fetch("/api/stripe/checkout", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (data.url) { window.location.href = data.url; return; }
      setMessage(data.error || data.message || "Stripe is not configured yet — choose cash, or set STRIPE_SECRET_KEY in Vercel.");
      return;
    }
    const res = await fetch("/api/bookings", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const data = await res.json();
    if (!res.ok) { setMessage(data.error || "Booking failed."); return; }
    setMessage(isFree
      ? `Booked for ${date} at ${time} (${duration} min). This lesson is free — no payment is needed. Pickup: ${pickup.trim()}. Drop-off: ${dropoff.trim()}.`
      : `Booked for ${date} at ${time} (${duration} min). Cash is due on the day — please bring £${data.lesson?.priceGbp ?? price}. Pickup: ${pickup.trim()}. Drop-off: ${dropoff.trim()}.`);
  }

  async function requestTime(e: React.FormEvent) {
    e.preventDefault();
    if (!session?.id) {
      setMessage("Please log in as a pupil to send a request.");
      return;
    }
    const res = await fetch("/api/time-requests", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ date, preferredTime, durationMinutes: duration, pickup: pickup.trim(), dropoff: dropoff.trim(), note: requestNote, pupilId: session.id }),
    });
    const data = await res.json();
    setMessage(res.ok ? "Request sent — Mark will let you know if he can do that time." : (data.error || "Could not send request."));
    setShowRequest(false);
  }

  if (sessionChecked && (!session || session.role !== "pupil")) {
    return (
      <div>
        <h1>Book a lesson</h1>
        <p className="card">Please <Link href="/pupil/login">log in as a pupil</Link> to book a lesson — or <Link href="/pupil/signup">sign up</Link> if you don&apos;t have an account yet.</p>
      </div>
    );
  }

  return (
    <div>
      <h1>Book a lesson</h1>
      <p className="muted">Lessons run 7am–6pm (last lesson finishes by 6pm). {isFree ? "Lessons are currently free of charge — no payment is needed. The prices below will apply once your instructor is qualified." : "Prices: 1 hour £40 · 1.5 hours £60 · 2 hours £80 — your instructor may have set a different price for you, which is applied at booking."} Enter your pickup and drop-off addresses first, then times will appear: there is a flat 30 minutes between lessons for different pupils (the same pupil may book back-to-back), and travel time between lessons must be no more than 30 min.</p>
      <form onSubmit={book} className="card">
        <label>Pickup address (full address)</label>
        <input value={pickup} onChange={(e) => setPickup(e.target.value)} placeholder="e.g. 12 Example Street, Bognor Regis PO21 1AA" required />
        <label>Drop-off address (full address — can be different, e.g. college)</label>
        <input value={dropoff} onChange={(e) => setDropoff(e.target.value)} placeholder="e.g. Chichester College, Westgate Fields, Chichester" required />
        <label>Lesson length</label>
        <select value={duration} onChange={(e) => setDuration(Number(e.target.value))}>
          {LESSON_DURATIONS.map((d) => <option key={d.minutes} value={d.minutes}>{d.label} — {isFree ? "Free" : `£${d.priceGbp}`}</option>)}
        </select>
        <label>Date</label>
        <input type="date" value={date} onChange={(e) => setDate(e.target.value)} required />
        {!ready && <p className="muted">Enter your pickup and drop-off addresses and a date above, and available times will show here.</p>}
        {ready && loadingSlots && <p>Checking times for that date…</p>}
        {ready && slotsReady && (
          <>
            <label>Time</label>
            <select value={time} onChange={(e) => setTime(e.target.value)} required>
              <option value="">Choose a time</option>
              {slots.map((s) => (
                <option key={s.startTime} value={s.startTime} disabled={!s.available}>
                  {s.startTime}–{s.endTime}{s.available ? "" : ` — unavailable (${s.reason || "busy"})`}
                </option>
              ))}
            </select>
            {availableSlots.length === 0 && (
              <p>No times available on {date} for a {duration}-minute lesson from those addresses. You can request another time below.</p>
            )}
          </>
        )}
        {isFree ? (
          <p className="muted">{duration === 60 ? "1 hour" : duration === 90 ? "1.5 hours" : "2 hours"}: Free — no payment is taken while your instructor trains.</p>
        ) : (
          <>
            <label>Payment</label>
            <select value={payment} onChange={(e) => setPayment(e.target.value as "stripe" | "cash")}>
              <option value="stripe">Pay by card (Stripe)</option>
              <option value="cash">Pay cash on the day</option>
            </select>
            <p className="muted">{duration === 60 ? "1 hour" : duration === 90 ? "1.5 hours" : "2 hours"}: £{price} (or your own price, if your instructor set one for you). Cash lessons are marked &ldquo;cash due&rdquo; until paid in person.</p>
          </>
        )}
        <button type="submit" disabled={!ready || !time}>Book lesson</button>
        {message && <p>{message}</p>}
      </form>

      <div className="card" style={{ marginTop: 16 }}>
        <h2>Can&apos;t see a time that works?</h2>
        <p className="muted">Ask for another time — Mark will see your request with your pickup and drop-off addresses.</p>
        {!showRequest
          ? <button type="button" className="secondary" onClick={() => setShowRequest(true)} disabled={!ready}>Request another time</button>
          : (
            <form onSubmit={requestTime}>
              <label>Preferred time (optional)</label>
              <input type="time" value={preferredTime} onChange={(e) => setPreferredTime(e.target.value)} />
              <label>Note (optional)</label>
              <input value={requestNote} onChange={(e) => setRequestNote(e.target.value)} placeholder="e.g. Only free after college" />
              <button type="submit">Send request</button>{" "}
              <button type="button" className="secondary" onClick={() => setShowRequest(false)}>Cancel</button>
            </form>
          )}
      </div>
    </div>
  );
}
