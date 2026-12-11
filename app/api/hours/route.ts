import { NextResponse } from "next/server";
import {
  addHourCredit,
  getBlockPaidGbp,
  getHoursBalanceMinutes,
  getInstructorStatus,
  getLessons,
  getUserById,
  listHourCredits,
} from "../../../lib/data";
import { pupilStats } from "../../../lib/pupil-stats";
import { BLOCK_MINUTES, getBlockPriceGbp, getHourlyRateGbp } from "../../../lib/pricing";

/**
 * GET /api/hours?pupilId=… — a pupil's hours picture: balance
 * (hours still to take), lesson stats, what a block of 10 lessons
 * costs them, and the recent ledger entries. The pupil's My Hours
 * page, the book page (pay-from-hours option) and the instructor's
 * pupil profile all read this.
 *
 * POST /api/hours — the instructor adds hours by hand (e.g. a
 * block paid in cash, or goodwill hours).
 * Body: { pupilId, minutes, note? } — minutes must be positive.
 * Demo auth, like the other instructor routes: in production,
 * check the caller is the instructor from the Auth.js session.
 */
export async function GET(req: Request) {
  const pupilId = new URL(req.url).searchParams.get("pupilId");
  if (!pupilId) {
    return NextResponse.json({ error: "pupilId is required." }, { status: 400 });
  }
  const pupil = await getUserById(pupilId);
  if (!pupil || pupil.role !== "pupil") {
    return NextResponse.json({ error: "Pupil not found." }, { status: 404 });
  }
  const [balanceMinutes, blockPaidGbp, lessons, entries, instructorStatus, hourlyRateGbp, blockPriceGbp] =
    await Promise.all([
      getHoursBalanceMinutes(pupilId),
      getBlockPaidGbp(pupilId),
      getLessons(),
      listHourCredits(pupilId),
      getInstructorStatus(),
      // Hourly rate ignores the free status: blocks can be bought
      // while lessons are free, banking hours for when charging
      // starts (see lib/pricing.ts).
      getHourlyRateGbp(pupilId),
      getBlockPriceGbp(pupilId),
    ]);
  const pupilLessons = lessons.filter((l) => l.pupilId === pupilId);
  return NextResponse.json({
    pupilId,
    balanceMinutes,
    stats: pupilStats(pupilLessons, { blockPaidGbp, hoursBalanceMinutes: balanceMinutes }),
    instructorStatus,
    hourlyRateGbp,
    blockMinutes: BLOCK_MINUTES,
    blockPriceGbp,
    entries: entries.slice(0, 20),
  });
}

export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));
  const { pupilId, minutes, note } = body as {
    pupilId?: string; minutes?: number; note?: string;
  };
  if (!pupilId || typeof minutes !== "number" || !Number.isFinite(minutes) || minutes <= 0 || minutes > 100 * 60) {
    return NextResponse.json(
      { error: "pupilId and a positive number of minutes (up to 100 hours) are required." },
      { status: 400 },
    );
  }
  const pupil = await getUserById(pupilId);
  if (!pupil || pupil.role !== "pupil") {
    return NextResponse.json({ error: "Pupil not found." }, { status: 404 });
  }
  const entry = await addHourCredit({
    id: `hours-${Date.now()}-manual`,
    pupilId,
    minutes: Math.round(minutes),
    amountGbp: 0,
    kind: "manual",
    note: (note || "").trim().slice(0, 200) || "Added by instructor",
    createdAt: new Date().toISOString(),
  });
  return NextResponse.json({
    entry,
    balanceMinutes: await getHoursBalanceMinutes(pupilId),
  });
}
