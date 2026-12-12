import { NextResponse } from "next/server";
import Stripe from "stripe";
import { getPriceGbp, getRemainderPriceGbp } from "../../../../lib/pricing";
import { getHoursBalanceMinutes, getInstructorStatus, getUserById } from "../../../../lib/data";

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
  // Free lessons are never paid for: while the instructor status is
  // "free", refuse to start a Checkout session — the book page books
  // the lesson directly with payment "free" instead. Stripe also
  // rejects a £0 session, so this guard is needed as well as the
  // one on the book page.
  if ((await getInstructorStatus()) === "free") {
    return NextResponse.json({ error: "Lessons are currently free — no payment is needed. Book the lesson directly instead of paying by card." }, { status: 400 });
  }
  // Bookings belong to a real pupil — no anonymous fallback.
  const pupilUser = pupilId ? await getUserById(pupilId) : undefined;
  if (!pupilUser || pupilUser.role !== "pupil") {
    return NextResponse.json({ error: "Please log in as a pupil to book a lesson." }, { status: 401 });
  }
  const duration = [60, 90, 120].includes(Number(body.durationMinutes)) ? Number(body.durationMinutes) : 60;
  const pupil = pupilUser.id;
  // Split lesson: banked hours cover part of the lesson and the
  // card pays only the uncovered remainder. The exact draw is
  // reworked in the webhook transaction; the charged remainder is
  // carried in metadata so the lesson records what was paid.
  const useHours = body.paymentMethod === "block";
  const balance = useHours ? await getHoursBalanceMinutes(pupil) : 0;
  const hoursDrawn = useHours ? Math.min(balance, duration) : 0;
  const remainderMinutes = duration - hoursDrawn;
  const priceGbp = useHours
    ? await getRemainderPriceGbp(pupil, remainderMinutes)
    : await getPriceGbp(pupil, duration);
  if (priceGbp <= 0) {
    return NextResponse.json({ error: "Lessons are currently free — no payment is needed." }, { status: 400 });
  }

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
              name: useHours
                ? `Driving lesson remainder — ${remainderMinutes} minutes to pay (${hoursDrawn} minutes from your block hours)`
                : `Driving lesson — ${duration} minutes`,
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
        paymentMethod: useHours ? "block" : "stripe",
        remainderPayment: "stripe",
        remainderGbp: String(priceGbp),
        ownCar: body.ownCar ? "1" : "0",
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
