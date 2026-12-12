import { NextResponse } from "next/server";
import Stripe from "stripe";
import { createBookedLesson } from "../../../../lib/bookings";
import { addHourCredit } from "../../../../lib/data";
import { BLOCK_MINUTES } from "../../../../lib/pricing";

/**
 * POST /api/stripe/webhook — Stripe webhook endpoint.
 *
 * Stripe calls this when a Checkout payment completes. The lesson
 * is created here (via the same shared logic as POST /api/bookings,
 * in lib/bookings.ts — availability is re-checked server-side, and
 * a lesson is never created twice for the same Checkout session).
 *
 * To wire it up in Stripe Dashboard → Developers → Webhooks:
 *   Endpoint URL: https://<your-domain>/api/stripe/webhook
 *   Events to send: checkout.session.completed
 *   Then set STRIPE_WEBHOOK_SECRET in Vercel to the signing secret
 *   Stripe shows for that endpoint (whsec_…).
 *
 * Signature verification: when STRIPE_WEBHOOK_SECRET is set, the
 * request is verified with Stripe's signature — unverified requests
 * are rejected. When it is NOT set (local dev only), the event is
 * parsed without verification and a warning is logged — do NOT run
 * like that in production, or anyone could fake a "paid" event and
 * create free lessons.
 *
 * Note: this route reads the raw request body (req.text()). Do not
 * add a JSON body parser in front of it — signature verification
 * needs the exact bytes Stripe sent.
 */
export async function POST(req: Request) {
  const secret = process.env.STRIPE_SECRET_KEY;
  if (!secret || secret.includes("REPLACE_ME")) {
    return NextResponse.json({ error: "Stripe is not configured yet." }, { status: 503 });
  }

  const rawBody = await req.text();
  const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET;
  const stripe = new Stripe(secret);

  let event: Stripe.Event;
  if (webhookSecret && !webhookSecret.includes("REPLACE_ME")) {
    const signature = req.headers.get("stripe-signature");
    if (!signature) {
      return NextResponse.json({ error: "Missing Stripe signature." }, { status: 400 });
    }
    try {
      event = stripe.webhooks.constructEvent(rawBody, signature, webhookSecret);
    } catch (err) {
      const message = err instanceof Error ? err.message : "Invalid signature.";
      return NextResponse.json({ error: `Webhook signature verification failed: ${message}` }, { status: 400 });
    }
  } else {
    // No webhook secret configured — local development only.
    // Accept the event unverified and log it, so Stripe CLI
    // (stripe listen) testing still works without a secret.
    console.warn("[stripe webhook] STRIPE_WEBHOOK_SECRET is not set — accepting event without signature verification. Set it in Vercel before going live.");
    try {
      event = JSON.parse(rawBody) as Stripe.Event;
    } catch {
      return NextResponse.json({ error: "Invalid webhook body." }, { status: 400 });
    }
  }

  if (event.type === "checkout.session.completed") {
    const session = event.data.object as Stripe.Checkout.Session;
    const m = session.metadata || {};

    // Block of 10 lessons: credit the hours to the pupil's
    // balance. Nothing is booked — booking draws from the balance.
    // Idempotent: the ledger entry is keyed by the Checkout
    // session id, so a retried webhook credits the hours once.
    if (m.kind === "block") {
      if (!m.pupilId) {
        console.error(`[stripe webhook] Block payment ${session.id} completed with no pupilId in metadata.`);
        return NextResponse.json({ received: true, hoursCredited: false });
      }
      const minutes = Number(m.minutes) > 0 ? Number(m.minutes) : BLOCK_MINUTES;
      const entry = await addHourCredit({
        id: `hours-${session.id}`,
        pupilId: m.pupilId,
        minutes,
        amountGbp: Number(m.amountGbp) || 0,
        kind: "block-purchase",
        stripeSessionId: session.id,
        note: "Block of 10 lessons",
        createdAt: new Date().toISOString(),
      });
      return NextResponse.json({ received: true, hoursCredited: true, entryId: entry.id });
    }

    const result = await createBookedLesson({
      date: m.date,
      startTime: m.startTime,
      durationMinutes: Number(m.durationMinutes),
      pickup: m.pickup,
      dropoff: m.dropoff,
      paymentMethod: m.paymentMethod === "block" ? "block" : "stripe",
      remainderPayment: "stripe",
      paidRemainderGbp: m.paymentMethod === "block" ? Number(m.remainderGbp) || 0 : undefined,
      ownCar: m.ownCar === "1",
      pupilId: m.pupilId,
      stripeSessionId: session.id,
    });
    if ("error" in result) {
      // Payment succeeded but the slot is no longer available (e.g.
      // the pupil booked it another way meanwhile). Log it and
      // return 200 so Stripe stops retrying — the payment will
      // need a refund / manual rebooking by the instructor.
      console.error(`[stripe webhook] Payment ${session.id} completed but lesson could not be created: ${result.error}`);
      return NextResponse.json({ received: true, lessonCreated: false, error: result.error });
    }
    return NextResponse.json({ received: true, lessonCreated: true, lessonId: result.lesson.id });
  }

  // Other events (e.g. checkout.session.async_payment_failed) are
  // acknowledged and ignored — nothing to do for them yet.
  return NextResponse.json({ received: true });
}
