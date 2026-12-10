"use client";

import { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import type { Lesson } from "../../../lib/types";

interface VerifyResult {
  paid: boolean;
  paymentStatus?: string;
  amountGbp?: number | null;
  metadata?: Record<string, string>;
  lesson?: Lesson | null;
  error?: string;
}

function SuccessContent() {
  const params = useSearchParams();
  const sessionId = params.get("session_id");
  const [result, setResult] = useState<VerifyResult | null>(null);
  const [loading, setLoading] = useState(true);
  // True while the payment is confirmed but the lesson has not
  // appeared yet — the webhook that creates the lesson usually
  // lands within a few seconds of the pupil returning from
  // checkout, but it can lag behind the redirect, so we keep
  // checking instead of showing a one-off "not there yet".
  const [confirming, setConfirming] = useState(false);

  useEffect(() => {
    if (!sessionId) { setLoading(false); return; }
    let cancelled = false;
    let attempts = 0;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const check = () => {
      fetch(`/api/stripe/verify?session_id=${encodeURIComponent(sessionId)}`)
        .then((r) => r.json())
        .then((d) => {
          if (cancelled) return;
          setResult(d);
          setLoading(false);
          // Stop on any terminal state: lesson found, an error,
          // or the payment not completed. Otherwise the payment
          // is confirmed and we are just waiting for the webhook
          // to create the lesson — check again shortly.
          const done = d?.lesson || d?.error || !d?.paid;
          if (!done && attempts < 12) {
            attempts += 1;
            setConfirming(true);
            timer = setTimeout(check, 2500);
          } else {
            setConfirming(false);
          }
        })
        .catch(() => { if (!cancelled) setLoading(false); });
    };
    check();
    return () => { cancelled = true; if (timer) clearTimeout(timer); };
  }, [sessionId]);

  if (!sessionId) {
    return (
      <div className="card">
        <h1>Payment</h1>
        <p>There is no payment to confirm — no Stripe session was given. If you paid by card, check your dashboard, or <Link href="/book">book a lesson</Link> again.</p>
      </div>
    );
  }
  if (loading) {
    return (
      <div className="card">
        <h1>Checking your payment…</h1>
        <p>Please wait while we confirm your payment with Stripe.</p>
      </div>
    );
  }
  if (!result || result.error) {
    return (
      <div className="card">
        <h1>We couldn&apos;t confirm your payment</h1>
        <p>{result?.error || "Something went wrong while checking with Stripe."} If money left your account, please contact Mark — do not book the same lesson again.</p>
        <p><Link href="/dashboard">Go to your dashboard</Link></p>
      </div>
    );
  }
  if (!result.paid) {
    return (
      <div className="card">
        <h1>Payment not completed</h1>
        <p>Stripe says this payment is <strong>{result.paymentStatus || "not paid"}</strong>, so no lesson has been booked. If you cancelled the payment, that&apos;s expected — <Link href="/book">try booking again</Link>, or choose cash on the day.</p>
      </div>
    );
  }

  const m = result.metadata || {};
  const lesson = result.lesson;
  return (
    <div className="card">
      <h1>Payment confirmed — thank you!</h1>
      <p>Your card payment of <strong>£{result.amountGbp ?? m.priceGbp ?? ""}</strong> was successful.</p>
      {lesson ? (
        <>
          <p>Your lesson is booked:</p>
          <p><strong>{lesson.date} at {lesson.startTime}</strong> — {lesson.durationMinutes} minutes — £{lesson.priceGbp}</p>
          <p>Pickup: {lesson.pickup}<br />Drop-off: {lesson.dropoff || lesson.pickup}</p>
        </>
      ) : (
        <>
          <p>Your lesson is being confirmed — it will appear on your dashboard in a moment:</p>
          <p><strong>{m.date} at {m.startTime}</strong> — {m.durationMinutes} minutes</p>
          <p>Pickup: {m.pickup}<br />Drop-off: {m.dropoff}</p>
          <p className="muted">{confirming ? "Still confirming — the booking usually appears within a few seconds, and this page will update when it does." : "Stripe has confirmed the payment; the booking itself is saved as soon as Stripe's confirmation reaches the site (usually within a few seconds). If it still isn't on your dashboard in a few minutes, contact Mark."}</p>
        </>
      )}
      <p><Link href="/dashboard">Go to your dashboard</Link> · <Link href="/schedule">View your schedule</Link></p>
    </div>
  );
}

export default function BookSuccessPage() {
  return (
    <Suspense fallback={<div className="card"><h1>Checking your payment…</h1></div>}>
      <SuccessContent />
    </Suspense>
  );
}
