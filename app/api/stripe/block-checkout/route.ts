import { NextResponse } from "next/server";
import Stripe from "stripe";
import { BLOCK_MINUTES, getBlockPriceGbp, getHourlyRateGbp } from "../../../../lib/pricing";
import { getInstructorStatus, getUserById } from "../../../../lib/data";

/**
 * POST /api/stripe/block-checkout — buy a block of 10 lessons.
 *
 * Body: { pupilId }
 *
 * A block is 10 hours at 10% off the pupil's hourly rate (their
 * effective 1-hour price — see lib/pricing.ts). Nothing is booked
 * at the point of sale: when Stripe confirms the payment, the
 * webhook (POST /api/stripe/webhook, metadata kind "block")
 * credits 600 minutes to the pupil's hours balance, and booking
 * lessons draws from it.
 *
 * While lessons are free, blocks are added free instead
 * (POST /api/hours/free-block) — no payment is taken until the
 * instructor is licensed to charge, so this route refuses then.
 * Test mode: Stripe test keys and the test card
 * 4242 4242 4242 4242. Returns 503 when STRIPE_SECRET_KEY is
 * not set.
 */
export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));
  const secret = process.env.STRIPE_SECRET_KEY;
  if (!secret || secret.includes("REPLACE_ME")) {
    return NextResponse.json({
      error: "Stripe is not configured yet.",
      message: "Set STRIPE_SECRET_KEY in Vercel.",
    }, { status: 503 });
  }

  const { pupilId } = body as { pupilId?: string };
  if ((await getInstructorStatus()) === "free") {
    return NextResponse.json(
      { error: "Lessons are free while your instructor trains — add a free block of 10 lessons from My Hours instead." },
      { status: 400 },
    );
  }
  const pupilUser = pupilId ? await getUserById(pupilId) : undefined;
  if (!pupilUser || pupilUser.role !== "pupil") {
    return NextResponse.json({ error: "Please log in as a pupil to buy a block of lessons." }, { status: 401 });
  }
  const [hourlyRateGbp, blockPriceGbp] = await Promise.all([
    getHourlyRateGbp(pupilUser.id),
    getBlockPriceGbp(pupilUser.id),
  ]);
  if (blockPriceGbp <= 0) {
    return NextResponse.json(
      { error: "A block can't be bought right now — please speak to your instructor." },
      { status: 400 },
    );
  }

  const base = (process.env.NEXTAUTH_URL || "").replace(/\/$/, "") || new URL(req.url).origin;

  try {
    const stripe = new Stripe(secret);
    const session = await stripe.checkout.sessions.create({
      mode: "payment",
      line_items: [
        {
          price_data: {
            currency: "gbp",
            unit_amount: blockPriceGbp * 100,
            product_data: {
              name: "Block of 10 driving lessons (10 hours)",
              description: `10 hours at 10% off the £${hourlyRateGbp}/hour rate — book lessons against these hours whenever suits you.`,
            },
          },
          quantity: 1,
        },
      ],
      success_url: `${base}/hours?bought=1&session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${base}/hours?cancelled=1`,
      client_reference_id: pupilUser.id,
      metadata: {
        kind: "block",
        pupilId: pupilUser.id,
        minutes: String(BLOCK_MINUTES),
        amountGbp: String(blockPriceGbp),
      },
    });
    return NextResponse.json({ url: session.url, sessionId: session.id });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Stripe error.";
    return NextResponse.json({ error: `Stripe error: ${message}` }, { status: 502 });
  }
}
