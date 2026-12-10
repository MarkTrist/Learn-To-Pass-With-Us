import { NextResponse } from "next/server";
import Stripe from "stripe";
import { findLessonByStripeSessionId } from "../../../../lib/data";

/**
 * GET /api/stripe/verify?session_id=cs_… — look up a Stripe
 * Checkout session (used by /book/success after Stripe redirects
 * the pupil back). Returns the session's payment status, the
 * booking details from its metadata, and the lesson if the
 * webhook has already created it.
 *
 * The webhook may not have run yet when the pupil lands on the
 * success page (Stripe usually delivers it within seconds), so
 * "paid but no lesson yet" is a normal, temporary state — the
 * success page says so, and the lesson appears on the dashboard
 * once the webhook lands.
 */
export async function GET(req: Request) {
  const secret = process.env.STRIPE_SECRET_KEY;
  if (!secret || secret.includes("REPLACE_ME")) {
    return NextResponse.json({ error: "Stripe is not configured yet." }, { status: 503 });
  }
  const sessionId = new URL(req.url).searchParams.get("session_id");
  if (!sessionId) {
    return NextResponse.json({ error: "session_id is required." }, { status: 400 });
  }
  try {
    const stripe = new Stripe(secret);
    const session = await stripe.checkout.sessions.retrieve(sessionId);
    const lesson = (await findLessonByStripeSessionId(session.id)) || null;
    return NextResponse.json({
      paid: session.payment_status === "paid",
      paymentStatus: session.payment_status,
      amountGbp: session.amount_total != null ? session.amount_total / 100 : null,
      currency: session.currency,
      metadata: session.metadata || {},
      lesson,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Could not retrieve the Stripe session.";
    return NextResponse.json({ error: `Stripe error: ${message}` }, { status: 502 });
  }
}
