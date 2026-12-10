import { NextResponse } from "next/server";
import Stripe from "stripe";
import { getPriceGbp } from "../../../../lib/pricing";

/**
 * POST /api/stripe/checkout — create a real Stripe Checkout session.
 *
 * Body: { date, startTime, durationMinutes, pickup, dropoff,
 *         paymentMethod, pupilId? }
 *
 * Price is worked out server-side (£40 / £60 / £80, or the pupil's
 * custom price — see lib/pricing.ts) and charged in GBP. No card
 * details are ever handled by this site — Stripe Checkout collects
 * them. The lesson itself is NOT created here: it is created by
 * POST /api/stripe/webhook when Stripe confirms the payment
 * (checkout.session.completed), using the booking details in the
 * session metadata. That way a lesson is only booked once the
 * payment has actually succeeded.
 *
 * Test mode: use Stripe test keys (sk_test_… / pk_test_…) and the
 * test card 4242 4242 4242 4242, any future expiry, any CVC.
 * Returns 503 when STRIPE_SECRET_KEY is not set.
 */
export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));
  const secret = process.env.STRIPE_SECRET_KEY;
  if (!secret || secret.includes("REPLACE_ME")) {
    return NextResponse.json({
      error: "Stripe is not configured yet.",
      message: "Set STRIPE_SECRET_KEY in Vercel (or choose cash at booking).",
    }, { status: 503 });
  }

  const { date, startTime, pickup, dropoff, pupilId } = body as {
    date?: string; startTime?: string; pickup?: string; dropoff?: string; pupilId?: string;
  };
  if (!date || !startTime || !pickup || !dropoff) {
    return NextResponse.json({ error: "Date, start time, pickup address and drop-off address are all required." }, { status: 400 });
  }
  const duration = [60, 90, 120].includes(Number(body.durationMinutes)) ? Number(body.durationMinutes) : 60;
  const pupil = pupilId || "pupil-1";
  const priceGbp = await getPriceGbp(pupil, duration);

  // Base URL for Stripe's redirect back to this site: NEXTAUTH_URL
  // in production (your Vercel domain), otherwise this request's origin.
  const base = (process.env.NEXTAUTH_URL || "").replace(/\/$/, "") || new URL(req.url).origin;

  try {
    const stripe = new Stripe(secret);
    const session = await stripe.checkout.sessions.create({
      mode: "payment",
      line_items: [
        {
          price_data: {
            currency: "gbp",
            unit_amount: priceGbp * 100,
            product_data: {
              name: `Driving lesson — ${duration} minutes`,
              description: `${date} at ${startTime} · Pickup: ${pickup}`,
            },
          },
          quantity: 1,
        },
      ],
      success_url: `${base}/book/success?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${base}/book?cancelled=1`,
      client_reference_id: pupil,
      // Stripe metadata values must be strings (max 500 chars each).
      metadata: {
        date,
        startTime,
        durationMinutes: String(duration),
        pickup: pickup.slice(0, 500),
        dropoff: dropoff.slice(0, 500),
        pupilId: pupil,
        paymentMethod: "stripe",
      },
    });
    return NextResponse.json({ url: session.url, sessionId: session.id });
  } catch (err) {
    // e.g. an invalid / revoked key returns Stripe's auth error —
    // surface it plainly instead of crashing.
    const message = err instanceof Error ? err.message : "Stripe error.";
    return NextResponse.json({ error: `Stripe error: ${message}` }, { status: 502 });
  }
}
