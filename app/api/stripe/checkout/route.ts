import { NextResponse } from "next/server";

/**
 * POST /api/stripe/checkout — create a Stripe Checkout session.
 *
 * PLACEHOLDER: returns a clear error until STRIPE_SECRET_KEY is set in
 * Vercel. When it is set, this creates a real Checkout session for the
 * lesson booked (£40 / £60 / £80, or the pupil's custom price — see
 * lib/pricing.ts) and returns its URL. No card details are ever
 * handled by this site — Stripe Checkout collects them.
 *
 * To wire it live:
 *   npm install stripe   (already in package.json)
 *   Set STRIPE_SECRET_KEY + NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY in Vercel.
 *   Optionally create a Price in Stripe Dashboard and use its ID below.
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
  // Live implementation (uncomment once keys are set and tested in Stripe test mode):
  //
  // const { getPriceGbp } = await import("../../../lib/pricing");
  // const duration = [60, 90, 120].includes(Number(body.durationMinutes)) ? Number(body.durationMinutes) : 60;
  // const priceGbp = getPriceGbp(body.pupilId || "pupil-1", duration);
  // const Stripe = (await import("stripe")).default;
  // const stripe = new Stripe(secret);
  // const session = await stripe.checkout.sessions.create({
  //   mode: "payment",
  //   line_items: [{ price_data: { currency: "gbp", unit_amount: priceGbp * 100,
  //     product_data: { name: `Driving lesson — ${duration} minutes` } }, quantity: 1 }],
  //   success_url: `${process.env.NEXTAUTH_URL || ""}/dashboard?paid=1`,
  //   cancel_url: `${process.env.NEXTAUTH_URL || ""}/book?cancelled=1`,
  //   metadata: { date: body.date, startTime: body.startTime, pickup: body.pickup, dropoff: body.dropoff, durationMinutes: String(duration) },
  // });
  // return NextResponse.json({ url: session.url });

  return NextResponse.json({ error: "Stripe Checkout wiring is commented out in this file — see the notes at the top." }, { status: 501 });
}
