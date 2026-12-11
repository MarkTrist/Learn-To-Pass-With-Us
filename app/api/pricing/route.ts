import { NextResponse } from "next/server";
import { getPupilPrices as getCustomPrices, getStandardPrices, getUsers } from "../../../lib/data";
import { getPupilPrices, setPupilPrice } from "../../../lib/pricing";

/**
 * GET /api/pricing — standard prices plus every pupil's prices.
 * Each pupil carries `prices` (what they actually pay: custom if
 * set, otherwise standard; all £0 while lessons are free) and
 * `customPrices` (only the durations the instructor set by hand —
 * a missing duration means "standard", so the pupil profile can
 * show blank inputs for standard). ?pupilId=… returns just that
 * pupil (archived pupils included, for their profile page).
 * POST /api/pricing — instructor sets a custom price for one pupil.
 * Body: { pupilId, durationMinutes: 60|90|120, priceGbp: number|null }
 * priceGbp null clears the custom price back to standard.
 * Demo only: in production, check the caller is the instructor.
 */
export async function GET(req: Request) {
  const pupilId = new URL(req.url).searchParams.get("pupilId");
  const [users, standard] = await Promise.all([getUsers(), getStandardPrices()]);
  const selected = users.filter(
    (u) => u.role === "pupil" && (pupilId ? u.id === pupilId : !u.archivedAt),
  );
  const pupils = await Promise.all(
    selected.map(async (u) => ({
      id: u.id,
      name: u.name,
      email: u.email,
      prices: await getPupilPrices(u.id),
      customPrices: await getCustomPrices(u.id),
    })),
  );
  return NextResponse.json({ standard, pupils });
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
  await setPupilPrice(pupilId, Number(durationMinutes), priceGbp ?? null);
  return NextResponse.json({
    pupilId,
    prices: await getPupilPrices(pupilId),
    customPrices: await getCustomPrices(pupilId),
  });
}
