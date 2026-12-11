"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import type { AvailabilitySlot } from "../../lib/types";
import { LESSON_DURATIONS } from "../../lib/pricing";
import {
  readSession,
  SESSION_CHANGED_EVENT,
  type ClientSession,
} from "../../lib/client-session";

/** Select value meaning "the pupil types an address instead". */
const OTHER_ADDRESS = "__other__";

/** Local date → YYYY-MM-DD (no UTC shift). */
function isoLocal(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function addDaysIso(iso: string, days: number): string {
  const [y, m, d] = iso.split("-").map(Number);
  return isoLocal(new Date(y, m - 1, d + days));
}

/** "2026-12-13" → "Sun 13 December 2026". */
function formatDateLong(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString("en-GB", {
    weekday: "short",
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}

export default function BookPage() {
  const [session, setSession] = useState<ClientSession | null>(null);
  const [sessionChecked, setSessionChecked] = useState(false);
  const [isFree, setIsFree] = useState(false);
  // Pickup / drop-off are derived from the pickers below: either a
  // saved address, or the address the pupil types in.
  const [pickupChoice, setPickupChoice] = useState("");
  const [dropoffChoice, setDropoffChoice] = useState("");
  const [pickupOther, setPickupOther] = useState("");
  const [dropoffOther, setDropoffOther] = useState("");
  const [addressOptions, setAddressOptions] = useState<{ label: string; address: string }[]>([]);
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
  // The lesson just booked, if any — shown in a confirmation
  // pop-up with OK (book another) and Take Me To My Schedule.
  const [bookedLesson, setBookedLesson] = useState<{
    date: string;
    startTime: string;
    durationMinutes: number;
    pickup: string;
    dropoff: string;
    priceGbp: number;
  } | null>(null);

  // Mini calendar for the date: a small month grid the pupil clicks,
  // instead of typing a date. Only today through 13 days ahead can
  // be picked — that is the window /api/availability returns (14
  // days), and past dates have no times. This also stops a mistyped
  // year (e.g. 2006) leaving the pupil with no times and no clue why.
  const [calendarOpen, setCalendarOpen] = useState(false);
  const [calendarMonth, setCalendarMonth] = useState<{ y: number; m: number }>(() => {
    const now = new Date();
    return { y: now.getFullYear(), m: now.getMonth() };
  });
  const todayIso = isoLocal(new Date());
  const maxIso = addDaysIso(todayIso, 13);
  const monthName = new Date(calendarMonth.y, calendarMonth.m, 1).toLocaleDateString("en-GB", { month: "long", year: "numeric" });
  const firstWeekday = (new Date(calendarMonth.y, calendarMonth.m, 1).getDay() + 6) % 7; // Monday first
  const daysInMonth = new Date(calendarMonth.y, calendarMonth.m + 1, 0).getDate();
  const atCurrentMonth =
    calendarMonth.y === Number(todayIso.slice(0, 4)) && calendarMonth.m === Number(todayIso.slice(5, 7)) - 1;
  const atMaxMonth =
    calendarMonth.y === Number(maxIso.slice(0, 4)) && calendarMonth.m === Number(maxIso.slice(5, 7)) - 1;

  function openCalendar() {
    if (calendarOpen) { setCalendarOpen(false); return; }
    if (date) {
      const [y, m] = date.split("-").map(Number);
      setCalendarMonth({ y, m: m - 1 });
    } else {
      const now = new Date();
      setCalendarMonth({ y: now.getFullYear(), m: now.getMonth() });
    }
    setCalendarOpen(true);
  }

  function shiftMonth(delta: number) {
    setCalendarMonth((cur) => {
      const d = new Date(cur.y, cur.m + delta, 1);
      return { y: d.getFullYear(), m: d.getMonth() };
    });
  }

  useEffect(() => {
    setSession(readSession());
    setSessionChecked(true);
    // The session can change without a reload — e.g. SessionSync
    // replacing a stale record after a Google sign-in — so re-check
    // it whenever it changes.
    const onChange = () => setSession(readSession());
    window.addEventListener(SESSION_CHANGED_EVENT, onChange);
    fetch("/api/settings")
      .then((r) => r.json())
      .then((d) => setIsFree(d.instructorStatus === "free"))
      .catch(() => setIsFree(false));
    return () => window.removeEventListener(SESSION_CHANGED_EVENT, onChange);
  }, []);

  // Saved addresses for the pickup / drop-off pickers: the pupil's
  // home address first, then any addresses they saved in Settings.
  // The pickup defaults to home, if there is one and nothing has
  // been chosen yet.
  useEffect(() => {
    setPickupChoice("");
    setDropoffChoice("");
    setPickupOther("");
    setDropoffOther("");
    if (session?.role !== "pupil" || !session?.id) { setAddressOptions([]); return; }
    fetch(`/api/pupil?pupilId=${encodeURIComponent(session.id)}`)
      .then((r) => r.json())
      .then((d) => {
        if (!d.pupil) return;
        const options: { label: string; address: string }[] = [];
        const seen = new Set<string>();
        const add = (label: string, address?: string) => {
          const a = (address || "").trim();
          if (a && !seen.has(a)) { seen.add(a); options.push({ label, address: a }); }
        };
        add("Home", d.pupil.homeAddress);
        (d.pupil.savedAddresses || []).forEach((a: { label: string; address: string }) => add(a.label || "Saved", a.address));
        setAddressOptions(options);
        const home = options[0]?.address || "";
        if (home) setPickupChoice((cur) => cur || home);
      })
      .catch(() => {});
  }, [session?.id, session?.role]);

  const pickup = pickupChoice === OTHER_ADDRESS ? pickupOther : pickupChoice;
  const dropoff = dropoffChoice === OTHER_ADDRESS ? dropoffOther : dropoffChoice;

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
    // Show the confirmation pop-up instead of an inline message.
    setBookedLesson({
      date,
      startTime: time,
      durationMinutes: duration,
      pickup: pickup.trim(),
      dropoff: dropoff.trim(),
      priceGbp: data.lesson?.priceGbp ?? price,
    });
  }

  /** Back to a fresh booking form, so another lesson can be booked. */
  function resetForm() {
    setBookedLesson(null);
    setMessage("");
    setDate("");
    setTime("");
    setDuration(60);
    setSlots([]);
    setSlotsReady(false);
    setShowRequest(false);
    setPickupChoice(addressOptions[0]?.address || "");
    setPickupOther("");
    setDropoffChoice("");
    setDropoffOther("");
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
      <p className="muted">Lessons run 7am–6pm (last lesson finishes by 6pm). {isFree ? "Lessons are currently free of charge — no payment is needed. The prices below will apply once your instructor is qualified." : "Prices: 1 hour £40 · 1.5 hours £60 · 2 hours £80 — your instructor may have set a different price for you, which is applied at booking."} Choose your pickup and drop-off addresses first, then times will appear: there is a flat 30 minutes between lessons for different pupils (the same pupil may book back-to-back), and travel time between lessons must be no more than 30 min.</p>
      <form onSubmit={book} className="card">
        <label>Pickup address</label>
        <select value={pickupChoice} onChange={(e) => setPickupChoice(e.target.value)} required>
          <option value="">Choose an address</option>
          {addressOptions.map((a) => (
            <option key={a.address} value={a.address}>{a.label}: {a.address}</option>
          ))}
          <option value={OTHER_ADDRESS}>Type a different address</option>
        </select>
        {pickupChoice === OTHER_ADDRESS && (
          <input value={pickupOther} onChange={(e) => setPickupOther(e.target.value)} placeholder="Full pickup address" required />
        )}
        <label>Drop-off address (can be different, e.g. college)</label>
        <select value={dropoffChoice} onChange={(e) => setDropoffChoice(e.target.value)} required>
          <option value="">Choose an address</option>
          {addressOptions.map((a) => (
            <option key={a.address} value={a.address}>{a.label}: {a.address}</option>
          ))}
          <option value={OTHER_ADDRESS}>Type a different address</option>
        </select>
        {dropoffChoice === OTHER_ADDRESS && (
          <input value={dropoffOther} onChange={(e) => setDropoffOther(e.target.value)} placeholder="Full drop-off address" required />
        )}
        <p className="muted">You can save more addresses in <Link href="/settings">Settings</Link>, and they will appear here.</p>
        <label>Lesson length</label>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          {LESSON_DURATIONS.map((d) => (
            <button key={d.minutes} type="button" className={duration === d.minutes ? "" : "secondary"} onClick={() => setDuration(d.minutes)} style={{ flex: "1 1 0" }}>
              {d.label} — {isFree ? "Free" : `£${d.priceGbp}`}
            </button>
          ))}
        </div>
        <label>Date</label>
        <div style={{ position: "relative" }}>
          <button type="button" className="secondary" onClick={openCalendar} style={{ width: "100%", textAlign: "left" }}>
            {date ? formatDateLong(date) : "Choose a date"}
          </button>
          {calendarOpen && (
            <>
              <div onClick={() => setCalendarOpen(false)} style={{ position: "fixed", inset: 0, zIndex: 40 }} aria-hidden="true" />
              <div className="card" style={{ position: "absolute", zIndex: 50, marginTop: 8, padding: 12, width: 300, maxWidth: "100%" }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
                  <button type="button" className="secondary" disabled={atCurrentMonth} onClick={() => shiftMonth(-1)} aria-label="Previous month">‹</button>
                  <strong>{monthName}</strong>
                  <button type="button" className="secondary" disabled={atMaxMonth} onClick={() => shiftMonth(1)} aria-label="Next month">›</button>
                </div>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(7, 1fr)", gap: 4, textAlign: "center" }}>
                  {["M", "T", "W", "T", "F", "S", "S"].map((w, i) => (
                    <span key={i} className="muted" style={{ fontSize: 12 }}>{w}</span>
                  ))}
                  {Array.from({ length: firstWeekday }, (_, i) => <span key={`blank-${i}`} />)}
                  {Array.from({ length: daysInMonth }, (_, i) => {
                    const day = i + 1;
                    const iso = isoLocal(new Date(calendarMonth.y, calendarMonth.m, day));
                    const disabled = iso < todayIso || iso > maxIso;
                    const selected = iso === date;
                    return (
                      <button key={day} type="button" disabled={disabled} className={selected ? "" : "secondary"} style={{ padding: "6px 0" }} onClick={() => { setDate(iso); setCalendarOpen(false); }}>
                        {day}
                      </button>
                    );
                  })}
                </div>
                <p className="muted" style={{ margin: "8px 0 0" }}>Lessons can be booked for the next 14 days.</p>
              </div>
            </>
          )}
        </div>
        {!ready && <p className="muted">Choose your pickup and drop-off addresses and a date above, and available times will show here.</p>}
        {ready && loadingSlots && <p>Checking times for that date…</p>}
        {ready && slotsReady && (
          <>
            <label>Time</label>
            {availableSlots.length > 0 ? (
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                {availableSlots.map((s) => (
                  <button key={s.startTime} type="button" className={time === s.startTime ? "" : "secondary"} onClick={() => setTime(s.startTime)}>
                    {s.startTime}
                  </button>
                ))}
              </div>
            ) : (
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

      {bookedLesson && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Lesson booked">
          <div className="modal">
            <h2>Lesson booked!</h2>
            <p>
              Your lesson is booked for <strong>{formatDateLong(bookedLesson.date)}</strong> at{" "}
              <strong>{bookedLesson.startTime}</strong> ({bookedLesson.durationMinutes} minutes).
            </p>
            <p className="muted">
              Pickup: {bookedLesson.pickup}<br />
              Drop-off: {bookedLesson.dropoff}<br />
              {isFree
                ? "Free — no payment is needed."
                : `£${bookedLesson.priceGbp} — cash due on the day, please bring it with you.`}
            </p>
            <p>
              <button type="button" onClick={resetForm}>OK</button>{" "}
              <button type="button" className="secondary" onClick={() => { window.location.href = "/schedule"; }}>
                Take Me To My Schedule
              </button>
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
