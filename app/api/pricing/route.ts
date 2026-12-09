import { NextResponse } from "next/server";
import { users } from "../../../lib/data";
import { STANDARD_PRICES, getPupilPrices, setPupilPrice } from "../../../lib/pricing";

/**
 * GET /api/pricing — standard prices plus every pupil's prices
 * (standard, unless the instructor set a custom price for them).
 * POST /api/pricing — instructor sets a custom price for one pupil.
 * Body: { pupilId, durationMinutes: 60|90|120, priceGbp: number|null }
 * priceGbp null clears the custom price back to standard.
 * Demo only: in production, check the caller is the instructor.
 */
export async function GET() {
  const pupils = users.filter((u) => u.role === "pupil").map((u) => ({
    id: u.id, name: u.name, email: u.email, prices: getPupilPrices(u.id),
  }));
  return NextResponse.json({ standard: STANDARD_PRICES, pupils });
}

export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));
  const { pupilId, durationMinutes, priceGbp } = body as {
    pupilId?: string; durationMinutes?: number; priceGbp?: number | null;
  };
  if (!pupilId || ![60, 90, 120].includes(Number(durationMinutes))) {
    return NextResponse.json({ error: "pupilId and a duration of 60, 90 or 120 minutes are required." }, { status: 400 });
  }
  if (priceGbp !== null && (typeof priceGbp !== "number" || priceGbp < 0)) {
    return NextResponse.json({ error: "Price must be a number in £, or null to use the standard price." }, { status: 400 });
  }
  setPupilPrice(pupilId, Number(durationMinutes), priceGbp ?? null);
  return NextResponse.json({ pupilId, prices: getPupilPrices(pupilId) });
}
