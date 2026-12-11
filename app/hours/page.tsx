"use client";

import { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import {
  readSession,
  SESSION_CHANGED_EVENT,
  type ClientSession,
} from "../../lib/client-session";

interface HoursEntry {
  id: string;
  minutes: number;
  amountGbp: number;
  kind: string;
  note?: string | null;
  createdAt: string;
}

interface HoursData {
  balanceMinutes: number;
  stats: {
    bookedMinutes: number;
    doneMinutes: number;
    upcomingCostGbp: number;
    paidTotalGbp: number;
    hoursStillToTakeMinutes: number;
  };
  instructorStatus: "free" | "trainee" | "adi";
  hourlyRateGbp: number;
  blockMinutes: number;
  blockPriceGbp: number;
  entries: HoursEntry[];
}

const ENTRY_LABELS: Record<string, string> = {
  "block-purchase": "Block bought",
  "free-block": "Free block added",
  lesson: "Lesson booked",
  refund: "Hours refunded",
  manual: "Added by your instructor",
};

/** 450 → "7h 30m", 420 → "7 hours", 60 → "1 hour", 0 → "0 hours". */
function formatHours(minutes: number): string {
  const sign = minutes < 0 ? "−" : "";
  const abs = Math.abs(minutes);
  const hours = Math.floor(abs / 60);
  const mins = abs % 60;
  if (mins === 0) return `${sign}${hours} hour${hours === 1 ? "" : "s"}`;
  if (hours === 0) return `${sign}${mins}m`;
  return `${sign}${hours}h ${mins}m`;
}

function formatEntryDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });
}

/**
 * My hours — the pupil's lesson-hours page: hours booked, hours
 * done, hours still to take (their block balance), cost coming up
 * and total paid, plus buying a block of 10 lessons (10 hours at
 * 10% off the hourly rate). Block hours are credited by the Stripe
 * webhook after payment, so returning from checkout polls until
 * the balance goes up — the same pattern as /book/success.
 */
function HoursContent() {
  const params = useSearchParams();
  const bought = params.get("bought") === "1";
  const cancelled = params.get("cancelled") === "1";
  const [session, setSession] = useState<ClientSession | null>(null);
  const [sessionChecked, setSessionChecked] = useState(false);
  const [data, setData] = useState<HoursData | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  // After a block purchase Stripe sends the pupil back here, but
  // the hours are credited by the webhook, which can land a few
  // seconds after the redirect — poll until the balance increases
  // (or a new block purchase appears) instead of showing a one-off
  // "not there yet".
  const [hoursAdded, setHoursAdded] = useState(false);
  const [stillAdding, setStillAdding] = useState(false);
  const [buying, setBuying] = useState(false);
  const [buyMessage, setBuyMessage] = useState("");

  // The signed-in user comes from the client session (localStorage).
  // It can change without a reload — e.g. SessionSync replacing a
  // stale record after a Google sign-in — so listen for the event
  // and re-read it, which re-runs the load below.
  useEffect(() => {
    setSession(readSession());
    setSessionChecked(true);
    const onChange = () => setSession(readSession());
    window.addEventListener(SESSION_CHANGED_EVENT, onChange);
    return () => window.removeEventListener(SESSION_CHANGED_EVENT, onChange);
  }, []);

  useEffect(() => {
    if (!sessionChecked) return;
    if (session?.role !== "pupil" || !session?.id) { setLoading(false); return; }
    const pupilId = session.id;
    let stopped = false;
    let attempts = 0;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let loadedOnce = false;
    // Baseline from the first load after returning from Stripe:
    // the purchase counts as credited once the balance rises above
    // it, or a block purchase appears that was not in that load.
    let baselineBalance: number | null = null;
    let baselineBlockIds: Set<string> | null = null;

    const load = () => {
      fetch(`/api/hours?pupilId=${encodeURIComponent(pupilId)}`)
        .then((r) => {
          if (!r.ok) throw new Error("Could not load hours.");
          return r.json();
        })
        .then((d: HoursData) => {
          if (stopped) return;
          setData(d);
          setLoading(false);
          setLoadError(false);
          loadedOnce = true;
          if (!bought) return;
          if (baselineBalance === null || baselineBlockIds === null) {
            baselineBalance = d.balanceMinutes;
            baselineBlockIds = new Set(
              d.entries.filter((e) => e.kind === "block-purchase").map((e) => e.id),
            );
            // The webhook may have beaten the redirect back here:
            // a block bought in the last few minutes is already in
            // this first load, so count it as added straight away.
            const recentBlock = d.entries.some(
              (e) =>
                e.kind === "block-purchase" &&
                Date.now() - new Date(e.createdAt).getTime() < 10 * 60 * 1000,
            );
            if (recentBlock) {
              setHoursAdded(true);
              setStillAdding(false);
              return;
            }
          }
          const credited =
            d.balanceMinutes > baselineBalance ||
            d.entries.some((e) => e.kind === "block-purchase" && !baselineBlockIds!.has(e.id));
          if (credited) {
            setHoursAdded(true);
            setStillAdding(false);
            return;
          }
          if (attempts < 12) {
            attempts += 1;
            setStillAdding(true);
            timer = setTimeout(load, 2500);
          } else {
            setStillAdding(false);
          }
        })
        .catch(() => {
          if (stopped) return;
          if (!loadedOnce) {
            setLoadError(true);
            setLoading(false);
            return;
          }
          // A hiccup mid-poll should not end the wait for the
          // webhook — keep checking until the attempts run out.
          if (bought && attempts < 12) {
            attempts += 1;
            timer = setTimeout(load, 2500);
          } else {
            setStillAdding(false);
          }
        });
    };
    load();
    return () => { stopped = true; if (timer) clearTimeout(timer); };
  }, [sessionChecked, session?.id, session?.role, bought]);

  async function buyBlock() {
    if (!session?.id || buying) return;
    setBuying(true);
    setBuyMessage("");
    try {
      const res = await fetch("/api/stripe/block-checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pupilId: session.id }),
      });
      const d = await res.json().catch(() => ({}));
      if (d.url) {
        window.location.href = d.url;
        return;
      }
      setBuyMessage(d.error || d.message || "Could not start the block purchase — please try again.");
    } catch {
      setBuyMessage("Could not start the block purchase — please try again.");
    }
    setBuying(false);
  }

  // While lessons are free, a block of 10 lessons is added free
  // instead of bought. One at a time: the server refuses while
  // hours are still left, and another can be added once those
  // are used up.
  async function addFreeBlock() {
    if (!session?.id || buying) return;
    setBuying(true);
    setBuyMessage("");
    try {
      const res = await fetch("/api/hours/free-block", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pupilId: session.id }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) {
        setBuyMessage(d.error || "Could not add the free block — please try again.");
        setBuying(false);
        return;
      }
      const fresh = await fetch(`/api/hours?pupilId=${encodeURIComponent(session.id)}`)
        .then((r) => r.json())
        .catch(() => null);
      if (fresh) setData(fresh);
      setBuyMessage("Free block added — 10 hours are on your balance, ready to book against.");
    } catch {
      setBuyMessage("Could not add the free block — please try again.");
    }
    setBuying(false);
  }

  if (sessionChecked && session?.role !== "pupil") {
    return (
      <div>
        <h1>My hours</h1>
        <p className="card">Please <Link href="/pupil/login">log in as a pupil</Link> to see your hours — or <Link href="/pupil/signup">sign up</Link> if you don&apos;t have an account yet.</p>
      </div>
    );
  }
  if (!sessionChecked || loading) {
    return (
      <div>
        <h1>My hours</h1>
        <p className="card">Loading your hours…</p>
      </div>
    );
  }
  if (loadError || !data) {
    return (
      <div>
        <h1>My hours</h1>
        <p className="card">Your hours could not be loaded right now — the database is not reachable. Please try again in a moment.</p>
      </div>
    );
  }

  const entries = [...data.entries].sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
  );

  return (
    <div>
      <h1>My hours</h1>
      {cancelled && <p className="card">Block purchase cancelled — no payment was taken.</p>}
      {bought && hoursAdded && (
        <p className="card">Your hours have been added — you now have {formatHours(data.balanceMinutes)} still to take.</p>
      )}
      {bought && !hoursAdded && stillAdding && (
        <p className="card">Thanks — your block hours are being added…</p>
      )}
      {bought && !hoursAdded && !stillAdding && (
        <p className="card">Thanks — your payment went through, but the hours haven&apos;t appeared yet. They usually land within a few seconds; refresh this page in a moment, and contact Mark if they&apos;re still missing.</p>
      )}
      <div className="card">
        <p>
          Hours booked: <strong>{formatHours(data.stats.bookedMinutes)}</strong> · Hours done:{" "}
          <strong>{formatHours(data.stats.doneMinutes)}</strong> · Hours still to take:{" "}
          <strong>{formatHours(data.balanceMinutes)}</strong>
        </p>
        <p>Cost coming up: £{data.stats.upcomingCostGbp} · Total paid: £{data.stats.paidTotalGbp}</p>
        <p><Link href="/book">Book a lesson</Link></p>
      </div>
      <div className="card">
        <h2>Block of 10 lessons</h2>
        {data.instructorStatus === "free" ? (
          <>
            <p>Lessons are free of charge while your instructor trains to become a qualified ADI — and so is a block of 10 lessons. Add 10 hours to your balance and book lessons against them; once they&apos;re used up, you can add another free block. Hours you&apos;ve banked stay yours to use. Once your instructor is qualified there will be a charge: a block will cost £{data.blockPriceGbp} (10% off the £{data.hourlyRateGbp} hourly rate).</p>
            {data.balanceMinutes > 0 ? (
              <p className="muted">You have {formatHours(data.balanceMinutes)} still to take — once those hours are used up, you can add another free block here.</p>
            ) : (
              <button type="button" onClick={addFreeBlock} disabled={buying}>
                Add free block of 10 lessons
              </button>
            )}
          </>
        ) : (
          <>
            <p>Block of 10 lessons — 10 hours for £{data.blockPriceGbp} (10% off the £{data.hourlyRateGbp} hourly rate). The hours are added to your balance straight away; you don&apos;t book anything now — book lessons against them whenever suits you, and cancelling a lesson gives the hours back.</p>
            <button type="button" onClick={buyBlock} disabled={buying}>
              Buy block — £{data.blockPriceGbp}
            </button>
          </>
        )}
        {buyMessage && <p>{buyMessage}</p>}
      </div>
      <div className="card">
        <h2>Recent activity</h2>
        {entries.length === 0 ? (
          <p className="muted">No hours activity yet.</p>
        ) : (
          entries.map((entry) => (
            <p key={entry.id}>
              {formatEntryDate(entry.createdAt)} — {ENTRY_LABELS[entry.kind] || entry.kind}:{" "}
              <strong>
                {entry.minutes > 0 ? `+${formatHours(entry.minutes)}` : formatHours(entry.minutes)}
              </strong>
              {entry.amountGbp > 0 ? ` · £${entry.amountGbp}` : ""}
              {entry.note ? <span className="muted"> — {entry.note}</span> : null}
            </p>
          ))
        )}
      </div>
    </div>
  );
}

export default function HoursPage() {
  return (
    <Suspense fallback={<div className="card"><h1>My hours</h1><p>Loading your hours…</p></div>}>
      <HoursContent />
    </Suspense>
  );
}
