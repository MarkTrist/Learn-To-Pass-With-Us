import { NextResponse } from "next/server";
import { getHoursBalanceMinutesTx, getInstructorStatus, getUserById, insertHourCreditTx } from "../../../../lib/data";
import { runInTransaction } from "../../../../lib/db";
import { BLOCK_MINUTES } from "../../../../lib/pricing";

/**
 * POST /api/hours/free-block — add a free block of 10 lessons.
 *
 * Body: { pupilId }
 *
 * While lessons are free (the instructor is training and holds no
 * trainee licence), a pupil can add a block of 10 lessons (10
 * hours) to their balance at no charge and book against those
 * hours. Once the hours are used up they can add another, for as
 * long as lessons stay free. Hours already banked stay theirs to
 * use after the instructor qualifies; from then on, new blocks
 * are bought by card (POST /api/stripe/block-checkout) instead.
 *
 * One block at a time: refused while the pupil still has hours
 * left, so free hours cannot be hoarded. The balance check and
 * the credit happen in one transaction under a per-pupil lock,
 * so two claims at once cannot both land.
 */
export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));
  const pupilId = body.pupilId ? String(body.pupilId) : "";
  const pupil = pupilId ? await getUserById(pupilId) : undefined;
  if (!pupil || pupil.role !== "pupil") {
    return NextResponse.json({ error: "Please log in as a pupil to add a block of lessons." }, { status: 401 });
  }
  if ((await getInstructorStatus()) !== "free") {
    return NextResponse.json(
      { error: "Lessons are charged for now — buy a block of 10 lessons instead." },
      { status: 400 },
    );
  }

  const result = await runInTransaction(async (client) => {
    await client.sql`SELECT pg_advisory_xact_lock(hashtext(${`hours:${pupilId}`}))`;
    const balance = await getHoursBalanceMinutesTx(client, pupilId);
    if (balance > 0) {
      const hours = Math.floor(balance / 60);
      const mins = balance % 60;
      const left = mins === 0 ? `${hours} hour${hours === 1 ? "" : "s"}` : `${hours}h ${mins}m`;
      return {
        error: `You still have ${left} still to take — use those hours first, then you can add another free block.`,
        status: 409,
      };
    }
    const entry = {
      id: `hours-${Date.now()}-free-block-${pupilId}`,
      pupilId,
      minutes: BLOCK_MINUTES,
      amountGbp: 0,
      kind: "free-block" as const,
      note: "Free block of 10 lessons",
      createdAt: new Date().toISOString(),
    };
    await insertHourCreditTx(client, entry);
    return { entry, balanceMinutes: BLOCK_MINUTES };
  });

  if ("error" in result) {
    return NextResponse.json({ error: result.error }, { status: result.status });
  }
  return NextResponse.json(result);
}
