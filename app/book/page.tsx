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
import AddressInput from "../../components/AddressInput";
import CarDetailsCard from "../../components/CarDetailsCard";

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

/** Block-hours balance in minutes → "10h 0m", "8h 30m", "45m". */
function formatHoursLeft(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return h > 0 ? `${h}h ${m}m` : `${m}m`;
}

export default function BookPage() {
  const [session, setSession] = useState<ClientSession | null>(null);
  const [sessionChecked, setSessionChecked] = useState(false);
  const [isFree, setIsFree] = useState(false);
  // Standard prices from the server (/api/settings); the defaults
  // below show until the fetch lands (and if it fails).
  const [prices, setPrices] = useState<Record<number, number>>({ 60: 40, 90: 60, 120: 80 });
  // Instructor manual booking: the pupil list and the pupil the
  // instructor is booking for. Pupils book for themselves and
  // never see the picker.
  const [pupils, setPupils] = useState<{ id: string; name: string }[]>([]);
  const [selectedPupilId, setSelectedPupilId] = useState("");
  // Block-hours balance (minutes) of the pupil being booked for,
  // from /api/hours. Null until loaded; only fetched once lessons
  // are chargeable.
  const [balanceMinutes, setBalanceMinutes] = useState<number | null>(null);
  // Block price / hourly rate for the pupil being booked for
  // (from /api/hours), for the block card on this page.
  const [blockPriceGbp, setBlockPriceGbp] = useState<number | null>(null);
  const [hourlyRateGbp, setHourlyRateGbp] = useState<number | null>(null);
  const [blockBusy, setBlockBusy] = useState(false);
  // Temporary learner insurance acknowledgement (while free).
  const [insuranceAck, setInsuranceAck] = useState(false);
  // Pupil's own car instead of the tuition car, with its own
  // taxed/insured/roadworthy confirmation.
  const [ownCar, setOwnCar] = useState(false);
  const [ownCarAck, setOwnCarAck] = useState(false);
  const [blockMessage, setBlockMessage] = useState("");
  // How the uncovered remainder of a split lesson is paid.
  const [remainderPayment, setRemainderPayment] = useState<"stripe" | "cash">("stripe");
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
  // Dates in the 14-day window with at least one available slot
  // for the chosen length/addresses, for dots on the calendar.
  // Null until addresses are chosen (availability depends on
  // travel between lessons, so it can't be known before then).
  const [availableDates, setAvailableDates] = useState<Set<string> | null>(null);
  const [time, setTime] = useState("");
  const [payment, setPayment] = useState<"stripe" | "cash" | "block" | "free">("stripe");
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
    hoursDrawnMinutes?: number;
    paymentMethod: string;
    pupilName: string;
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
      .then((d) => {
        setIsFree(d.instructorStatus === "free");
        if (d.prices) {
          setPrices({
            60: d.prices[60] ?? 40,
            90: d.prices[90] ?? 60,
            120: d.prices[120] ?? 80,
          });
        }
      })
      .catch(() => setIsFree(false));
    return () => window.removeEventListener(SESSION_CHANGED_EVENT, onChange);
  }, []);

  const isInstructor = session?.role === "instructor";
  // The pupil the lesson is for: pupils book for themselves; the
  // instructor books manually for the pupil they pick. Everything
  // below (addresses, availability, hours, the booking itself)
  // follows this pupil.
  const bookingPupilId = isInstructor
    ? selectedPupilId
    : session?.role === "pupil"
      ? session.id || ""
      : "";
  const bookingPupilName = isInstructor
    ? pupils.find((p) => p.id === selectedPupilId)?.name || ""
    : "";

  // Instructor manual booking: load the pupil list for the picker.
  useEffect(() => {
    if (!isInstructor) { setPupils([]); return; }
    fetch("/api/pupils")
      .then((r) => r.json())
      .then((d) => setPupils((d.pupils || []).map((p: { id: string; name: string }) => ({ id: p.id, name: p.name }))))
      .catch(() => setPupils([]));
  }, [isInstructor]);

  // Saved addresses for the pickup / drop-off pickers: the pupil's
  // home address first, then any addresses they saved in Settings.
  // The pickup defaults to home, if there is one and nothing has
  // been chosen yet. Re-runs when the pupil being booked for
  // changes (the instructor picking a different pupil).
  useEffect(() => {
    setPickupChoice("");
    setDropoffChoice("");
    setPickupOther("");
    setDropoffOther("");
    if (!bookingPupilId) { setAddressOptions([]); return; }
    fetch(`/api/pupil?pupilId=${encodeURIComponent(bookingPupilId)}`)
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
  }, [bookingPupilId]);

  // Block-hours balance for the pupil being booked for, so the
  // payment options can offer "use my/their hours". Fetched even
  // while lessons are free: pupils add a free block of 10 lessons
  // to their hours then, and booking draws from it.
  function refreshBalance() {
    if (!bookingPupilId) { setBalanceMinutes(null); return; }
    fetch(`/api/hours?pupilId=${encodeURIComponent(bookingPupilId)}`)
      .then((r) => r.json())
      .then((d) => {
        setBalanceMinutes(typeof d.balanceMinutes === "number" ? d.balanceMinutes : null);
        setBlockPriceGbp(typeof d.blockPriceGbp === "number" ? d.blockPriceGbp : null);
        setHourlyRateGbp(typeof d.hourlyRateGbp === "number" ? d.hourlyRateGbp : null);
      })
      .catch(() => setBalanceMinutes(null));
  }
  useEffect(refreshBalance, [bookingPupilId]);

  const hasHours = balanceMinutes !== null && balanceMinutes > 0;
  // Split lesson: banked hours cover as much as they can; the
  // rest is the paid remainder (free while lessons are free).
  const hoursCover = hasHours ? Math.min(balanceMinutes ?? 0, duration) : 0;
  const remainderMinutes = duration - hoursCover;
  const remainderPrice = Math.round(((hourlyRateGbp ?? prices[60] ?? 40) * remainderMinutes) / 60);
  const canPayFromHours = hasHours;
  // What will actually be charged: a "block" choice stops being
  // valid the moment the balance no longer covers the lesson
  // (longer length picked, hours just spent), so fall back to
  // free/card/cash rather than offering hours that aren't there.
  // The server re-checks the balance at booking either way.
  const effectivePayment: "stripe" | "cash" | "block" | "free" =
    payment === "block" && !canPayFromHours
      ? isFree
        ? "free"
        : isInstructor
          ? "cash"
          : "stripe"
      : payment;

  // Default payment: banked hours first whenever the pupil has
  // any (split lesson if they cover only part); otherwise free
  // while lessons are free, card for pupils, cash for the
  // instructor (the pupil isn't there to pay by card).
  useEffect(() => {
    if (canPayFromHours) setPayment("block");
    else if (isFree) setPayment("free");
    else setPayment(isInstructor ? "cash" : "stripe");
    setRemainderPayment(isInstructor ? "cash" : "stripe");
  }, [canPayFromHours, isInstructor, isFree]);

  const pickup = pickupChoice === OTHER_ADDRESS ? pickupOther : pickupChoice;
  const dropoff = dropoffChoice === OTHER_ADDRESS ? dropoffOther : dropoffChoice;

  const price = isFree ? 0 : (prices[duration] ?? LESSON_DURATIONS.find((d) => d.minutes === duration)?.priceGbp ?? 40);
  const ready = pickup.trim() && dropoff.trim() && date && !!bookingPupilId;

  // Slots only appear once pickup + drop-off + date are entered, because
  // availability depends on travel time from the previous lesson and
  // to the next one (max 30 min). There is a flat 30 minutes
  // between lessons for different pupils; the same pupil may
  // book back-to-back (e.g. to make a 2-hour or 4-hour block).
  // The pupil id is the pupil being booked for (the signed-in
  // pupil, or the instructor's pick), so the back-to-back rule is
  // checked against their own lessons.
  useEffect(() => {
    if (!ready) { setSlots([]); setSlotsReady(false); setTime(""); return; }
    setLoadingSlots(true);
    const q = new URLSearchParams({
      duration: String(duration), pickup: pickup.trim(), dropoff: dropoff.trim(), pupilId: bookingPupilId,
    });
    fetch(`/api/availability?${q.toString()}`).then((r) => r.json()).then((d) => {
      const day = (d.slots || []).filter((s: AvailabilitySlot) => s.date === date);
      setSlots(day); setSlotsReady(true); setLoadingSlots(false); setTime("");
    }).catch(() => setLoadingSlots(false));
  }, [pickup, dropoff, duration, date, ready, bookingPupilId]);

  const availableSlots = slots.filter((s) => s.available);

  // Calendar dots: once pickup + drop-off are chosen, fetch the
  // whole 14-day window so days with a free slot can be marked.
  useEffect(() => {
    if (!pickup.trim() || !dropoff.trim() || !bookingPupilId) { setAvailableDates(null); return; }
    const q = new URLSearchParams({
      duration: String(duration), pickup: pickup.trim(), dropoff: dropoff.trim(), pupilId: bookingPupilId,
    });
    let cancelled = false;
    fetch(`/api/availability?${q.toString()}`).then((r) => r.json()).then((d) => {
      if (cancelled) return;
      const dates = new Set<string>();
      (d.slots || []).forEach((s: AvailabilitySlot) => { if (s.available) dates.add(s.date); });
      setAvailableDates(dates);
    }).catch(() => { if (!cancelled) setAvailableDates(null); });
    return () => { cancelled = true; };
  }, [pickup, dropoff, duration, bookingPupilId]);

  // Add a free block (while lessons are free) or buy one (once
  // charging, pupil only — the instructor can't pay by card for
  // them) without leaving the booking page.
  async function addBlock() {
    if (!bookingPupilId) return;
    setBlockBusy(true); setBlockMessage("");
    try {
      if (isFree) {
        const res = await fetch("/api/hours/free-block", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ pupilId: bookingPupilId }),
        });
        const d = await res.json();
        if (!res.ok) { setBlockMessage(d.error || "Could not add the free block."); return; }
        setBlockMessage(`Free block added — ${isInstructor ? "they now have" : "you now have"} ${formatHoursLeft(d.balanceMinutes)} still to take.`);
        refreshBalance();
      } else {
        const res = await fetch("/api/stripe/block-checkout", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ pupilId: bookingPupilId }),
        });
        const d = await res.json();
        if (d.url) { window.location.href = d.url; return; }
        setBlockMessage(d.error || "Could not start the block payment.");
      }
    } finally { setBlockBusy(false); }
  }

  async function book(e: React.FormEvent) {
    e.preventDefault();
    setMessage("");
    if (!bookingPupilId) {
      setMessage(isInstructor ? "Choose a pupil to book a lesson for." : "Please log in as a pupil to book a lesson.");
      return;
    }
    const body = { date, startTime: time, durationMinutes: duration, pickup: pickup.trim(), dropoff: dropoff.trim(), pupilId: bookingPupilId, paymentMethod: effectivePayment, remainderPayment, ownCar };
    const splitByCard = effectivePayment === "block" && remainderMinutes > 0 && remainderPayment === "stripe" && !isInstructor;
    if (!isFree && (effectivePayment === "stripe" || splitByCard)) {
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
    // A lesson booked against block hours reduces the balance —
    // refresh it so booking another lesson shows the hours left.
    if (effectivePayment === "block") refreshBalance();
    // Show the confirmation pop-up instead of an inline message.
    setBookedLesson({
      date,
      startTime: time,
      durationMinutes: duration,
      pickup: pickup.trim(),
      dropoff: dropoff.trim(),
      priceGbp: data.lesson?.priceGbp ?? price,
      hoursDrawnMinutes: data.lesson?.hoursDrawnMinutes ?? 0,
      paymentMethod: data.lesson?.paymentMethod ?? effectivePayment,
      pupilName: bookingPupilName,
    });
  }

  /** Back to a fresh booking form, so another lesson can be booked.
   * The instructor's picked pupil is kept, so they can book that
   * pupil another lesson straight away. */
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

  // Logged out: the log-in prompt. Pupils book for themselves;
  // the instructor books manually for a pupil they pick.
  if (sessionChecked && !session) {
    return (
      <div>
        <h1>Book a lesson</h1>
        <p className="card">Please <Link href="/pupil/login">log in as a pupil</Link> to book a lesson — or <Link href="/pupil/signup">sign up</Link> if you don&apos;t have an account yet.</p>
      </div>
    );
  }

  return (
    <div>
      <h1>{isInstructor ? "Book a lesson for a pupil" : "Book a lesson"}</h1>
      <p className="muted">Lessons start from 7am, with the last lesson starting at 6pm. {isFree ? "Lessons are currently free of charge — no payment is needed. The prices below will apply once your instructor is qualified." : `Prices: 1 hour £${prices[60]} · 1.5 hours £${prices[90]} · 2 hours £${prices[120]} — ${isInstructor ? "a pupil's own price, if you set one for them, is" : "your instructor may have set a different price for you, which is"} applied at booking.`} Choose {isInstructor ? "the pupil and their" : "your"} pickup and drop-off addresses first, then times will appear: there is a flat 30 minutes between lessons for different pupils (the same pupil may book back-to-back), and travel time between lessons must be no more than 30 min.</p>
      {bookingPupilId && balanceMinutes !== null && (
        <div className="card" style={{ marginBottom: 16 }}>
          <h2>Block of 10 lessons</h2>
          <p className="muted">
            {isInstructor ? "They have" : "You have"} <strong>{formatHoursLeft(balanceMinutes)}</strong> of block hours still to take.
            {isFree
              ? " While lessons are free, a block of 10 lessons (10 hours) is free too — add it to the balance and book lessons against it. Once it's used up, another free block can be added. Banked hours stay yours to use once your instructor is qualified."
              : ` A block is 10 hours${blockPriceGbp !== null ? ` for £${blockPriceGbp} (10% off the hourly rate)` : ""}, added to the balance straight away — book lessons against it whenever suits, and cancelling gives the hours back.`}
          </p>
          {isFree && balanceMinutes > 0 ? (
            <p className="muted">Once those hours are used up, another free block can be added here.</p>
          ) : isInstructor && !isFree ? (
            <p className="muted">Pupils buy blocks themselves by card from this page or My Hours; cash blocks can be added from their profile on the Pupils page.</p>
          ) : (
            <button type="button" onClick={addBlock} disabled={blockBusy}>
              {isFree ? "Add free block of 10 lessons" : `Buy block of 10 lessons${blockPriceGbp !== null ? ` — £${blockPriceGbp}` : ""}`}
            </button>
          )}
          {blockMessage && <p>{blockMessage}</p>}
        </div>
      )}
      <form onSubmit={book} className="card">
        {isInstructor && (
          <>
            <label>Book a lesson for:</label>
            <select value={selectedPupilId} onChange={(e) => setSelectedPupilId(e.target.value)} required>
              <option value="">Choose a pupil</option>
              {pupils.map((p) => (
                <option key={p.id} value={p.id}>{p.name}</option>
              ))}
            </select>
          </>
        )}
        <label>Pickup address</label>
        <select value={pickupChoice} onChange={(e) => setPickupChoice(e.target.value)} required>
          <option value="">Choose an address</option>
          {addressOptions.map((a) => (
            <option key={a.address} value={a.address}>{a.label}: {a.address}</option>
          ))}
          <option value={OTHER_ADDRESS}>Type a different address</option>
        </select>
        {pickupChoice === OTHER_ADDRESS && (
          <AddressInput value={pickupOther} onChange={setPickupOther} placeholder="Start typing the pickup address and pick it from the list" required />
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
          <AddressInput value={dropoffOther} onChange={setDropoffOther} placeholder="Start typing the drop-off address and pick it from the list" required />
        )}
        {isInstructor ? (
          <p className="muted">The pupil&apos;s home and saved addresses appear here once you pick a pupil.</p>
        ) : (
          <p className="muted">You can save more addresses in <Link href="/settings">Settings</Link>, and they will appear here.</p>
        )}
        <label>Lesson length</label>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          {LESSON_DURATIONS.map((d) => (
            <button key={d.minutes} type="button" className={duration === d.minutes ? "" : "secondary"} onClick={() => setDuration(d.minutes)} style={{ flex: "1 1 0" }}>
              {d.label} — {isFree ? "Free" : `£${prices[d.minutes] ?? d.priceGbp}`}
            </button>
          ))}
        </div>
        <label>Car</label>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <button type="button" className={!ownCar ? "" : "secondary"} onClick={() => setOwnCar(false)} style={{ flex: "1 1 0" }}>
            Instructor&apos;s car
          </button>
          <button type="button" className={ownCar ? "" : "secondary"} onClick={() => setOwnCar(true)} style={{ flex: "1 1 0" }}>
            {isInstructor ? "Pupil's own car" : "Use my own car"}
          </button>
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
                    const isToday = iso === todayIso;
                    const hasSlots = !disabled && availableDates !== null && availableDates.has(iso);
                    const noSlots = !disabled && availableDates !== null && !availableDates.has(iso);
                    return (
                      <button
                        key={day}
                        type="button"
                        disabled={disabled}
                        className={selected ? "" : "secondary"}
                        aria-label={`${formatDateLong(iso)}${isToday ? " (today)" : ""}${hasSlots ? " — times available" : noSlots ? " — no times available" : ""}`}
                        style={{
                          padding: "6px 0 4px",
                          fontWeight: isToday || hasSlots ? 800 : undefined,
                          background: hasSlots && !selected ? "rgba(14, 124, 123, 0.12)" : undefined,
                          boxShadow: isToday ? "inset 0 0 0 2px var(--amber)" : undefined,
                          opacity: noSlots && !selected ? 0.45 : undefined,
                        }}
                        onClick={() => { setDate(iso); setCalendarOpen(false); }}
                      >
                        {day}
                        <span aria-hidden="true" style={{ display: "block", height: 5, lineHeight: "5px", fontSize: 10, color: selected ? "#fff" : "var(--teal)" }}>
                          {hasSlots ? "●" : " "}
                        </span>
                      </button>
                    );
                  })}
                </div>
                <p className="muted" style={{ margin: "8px 0 0" }}>
                  Lessons can be booked for the next 14 days. Today is ringed in amber.
                  {availableDates !== null
                    ? " Days with a dot have times available for this lesson length and addresses; faded days have none."
                    : " Choose pickup and drop-off addresses and days with times available will get a dot."}
                </p>
              </div>
            </>
          )}
        </div>
        {!ready && (
          <p className="muted">
            {isInstructor && !selectedPupilId
              ? "Choose a pupil above, then their pickup and drop-off addresses and a date, and available times will show here."
              : `Choose ${isInstructor ? "the" : "your"} pickup and drop-off addresses and a date above, and available times will show here.`}
          </p>
        )}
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
              <p>No times available on {date} for a {duration}-minute lesson from those addresses. {isInstructor ? "Try another date or lesson length, or open the day on your Schedule page." : "You can request another time below."}</p>
            )}
          </>
        )}
        {isFree && !(balanceMinutes !== null && balanceMinutes > 0) ? (
          <p className="muted">{duration === 60 ? "1 hour" : duration === 90 ? "1.5 hours" : "2 hours"}: Free — no payment is taken while {isInstructor ? "you train" : "your instructor trains"}.</p>
        ) : (
          <>
            <label>{isFree ? "Block hours" : "Payment"}</label>
            <select value={effectivePayment} onChange={(e) => setPayment(e.target.value as "stripe" | "cash" | "block" | "free")}>
              {canPayFromHours && (
                <option value="block">
                  {isInstructor ? "Use their hours" : "Use my hours"} first ({formatHoursLeft(balanceMinutes ?? 0)} left)
                  {remainderMinutes > 0 ? ` — ${formatHoursLeft(hoursCover)} from hours, ${formatHoursLeft(remainderMinutes)} ${isFree ? "free" : "to pay"}` : ""}
                </option>
              )}
              {isFree && <option value="free">{isInstructor ? "Free lesson (keep their hours)" : "Free lesson (keep my hours)"}</option>}
              {!isFree && !isInstructor && <option value="stripe">Pay by card (Stripe)</option>}
              {!isFree && <option value="cash">{isInstructor ? "Cash on the day" : "Pay cash on the day"}</option>}
            </select>
            {effectivePayment === "block" && remainderMinutes > 0 && !isFree && (
              <>
                <label>Pay the remaining {formatHoursLeft(remainderMinutes)} (£{remainderPrice}) by</label>
                <select value={remainderPayment} onChange={(e) => setRemainderPayment(e.target.value as "stripe" | "cash")}>
                  {!isInstructor && <option value="stripe">Card (Stripe)</option>}
                  <option value="cash">Cash on the day</option>
                </select>
              </>
            )}
            <p className="muted">
              {duration === 60 ? "1 hour" : duration === 90 ? "1.5 hours" : "2 hours"}:{" "}
              {effectivePayment === "block"
                ? remainderMinutes > 0
                  ? `${formatHoursLeft(hoursCover)} from ${isInstructor ? "their" : "your"} block hours, ${formatHoursLeft(remainderMinutes)} ${isFree ? `free while ${isInstructor ? "you train" : "your instructor trains"}` : `to pay (£${remainderPrice}${remainderPayment === "cash" || isInstructor ? ", cash due on the day" : " by card"})`} (${formatHoursLeft((balanceMinutes ?? 0) - hoursCover)} of hours left afterwards).`
                  : `booked against ${isInstructor ? "their" : "your"} block hours (${formatHoursLeft((balanceMinutes ?? 0) - duration)} left afterwards)${isFree ? " — free while your instructor trains" : ""}.`
                : effectivePayment === "free"
                  ? `Free — no payment is taken while ${isInstructor ? "you train" : "your instructor trains"}, and ${isInstructor ? "their" : "your"} block hours stay untouched.`
                  : `£${price} (or ${isInstructor ? "their" : "your"} own price, if ${isInstructor ? "you" : "your instructor"} set one). Cash lessons are marked “cash due” until paid in person.`}
            </p>
          </>
        )}
        {ownCar ? (
          <div className="card" style={{ margin: "12px 0", padding: 12 }}>
            <strong>Using {isInstructor ? "the pupil's" : "your"} own car — please confirm</strong>
            <p className="muted" style={{ margin: "6px 0" }}>
              {isInstructor
                ? "The pupil confirms their car is taxed, has a valid MOT where required, is insured for them to drive as a learner with you supervising, is roadworthy, and will display L plates front and back. Check their insurance certificate before the lesson."
                : "Your car must be taxed, have a valid MOT where required, be insured for you to drive as a learner with your instructor supervising, be roadworthy, and display L plates front and back. Your instructor will check your insurance certificate before the lesson — if the car is not insured for learner driving, the lesson cannot go ahead. See clause 3.3 of the terms."}
            </p>
            {!isInstructor && (
              <label style={{ display: "flex", gap: 8, alignItems: "flex-start" }}>
                <input type="checkbox" checked={ownCarAck} onChange={(e) => setOwnCarAck(e.target.checked)} style={{ marginTop: 3 }} />
                <span>I confirm my car is taxed, has a valid MOT where required, is insured for me to drive as a learner with my instructor supervising, is roadworthy, and will display L plates front and back.</span>
              </label>
            )}
          </div>
        ) : isFree && (
          <div className="card" style={{ margin: "12px 0", padding: 12 }}>
            <strong>Insurance — please read</strong>
            <p className="muted" style={{ margin: "6px 0" }}>
              {isInstructor
                ? "You are not insured as a driving instructor yet, so the pupil must arrange their own temporary learner driver insurance covering them to drive your car for the whole lesson, and show you proof of cover before it starts. No valid cover, no lesson."
                : "Your instructor is not yet insured as a driving instructor, so his insurance does not cover you to drive his car. Before the lesson you must arrange your own temporary learner driver insurance covering you to drive the tuition car for the whole lesson, and show your instructor proof of cover (for example, the certificate on your phone) before it starts. The cover is arranged by you directly with the insurer — lessons themselves are free. If you do not have valid cover, the lesson cannot go ahead. See clause 2.5 of the terms."}
            </p>
            {!isInstructor && (
              <label style={{ display: "flex", gap: 8, alignItems: "flex-start" }}>
                <input type="checkbox" checked={insuranceAck} onChange={(e) => setInsuranceAck(e.target.checked)} style={{ marginTop: 3 }} />
                <span>I understand I must have temporary learner driver insurance covering me to drive the instructor&apos;s car for this lesson, and show proof of cover before it starts.</span>
              </label>
            )}
            <CarDetailsCard />
          </div>
        )}
        <button type="submit" disabled={!ready || !time || (!isInstructor && (ownCar ? !ownCarAck : isFree && !insuranceAck))}>Book lesson</button>
        {message && <p>{message}</p>}
      </form>

      {/* Pupils can ask for another time; the instructor books
          manually above, so they don't need the request card. */}
      {!isInstructor && (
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
      )}

      {bookedLesson && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Lesson booked">
          <div className="modal">
            <h2>{isInstructor && bookedLesson.pupilName ? `Lesson booked for ${bookedLesson.pupilName}` : "Lesson booked!"}</h2>
            <p>
              {isInstructor && bookedLesson.pupilName ? `${bookedLesson.pupilName}'s lesson is booked for ` : "Your lesson is booked for "}<strong>{formatDateLong(bookedLesson.date)}</strong> at{" "}
              <strong>{bookedLesson.startTime}</strong> ({bookedLesson.durationMinutes} minutes).
            </p>
            <p className="muted">
              Pickup: {bookedLesson.pickup}<br />
              Drop-off: {bookedLesson.dropoff}<br />
              {bookedLesson.paymentMethod === "block"
                ? (bookedLesson.hoursDrawnMinutes ?? 0) > 0 && (bookedLesson.hoursDrawnMinutes ?? 0) < bookedLesson.durationMinutes
                  ? `${formatHoursLeft(bookedLesson.hoursDrawnMinutes ?? 0)} from ${isInstructor ? "their" : "your"} block hours, ${formatHoursLeft(bookedLesson.durationMinutes - (bookedLesson.hoursDrawnMinutes ?? 0))} ${isFree ? "free" : `to pay — £${bookedLesson.priceGbp} cash due on the day`}.`
                  : `Booked against ${isInstructor ? "their" : "your"} block hours${isFree ? " — free while your instructor trains" : ""}.`
                : bookedLesson.paymentMethod === "free" || isFree
                  ? "Free — no payment is needed."
                  : `£${bookedLesson.priceGbp} — cash due on the day${isInstructor ? "." : ", please bring it with you."}`}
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
