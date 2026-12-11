import type { Lesson } from "./types";

export interface PupilStats {
  /** Total minutes of lessons still booked (status "booked"). */
  bookedMinutes: number;
  /** Total minutes of lessons done (status "completed"). */
  doneMinutes: number;
  /** What the pupil still owes: the stored price of lessons
   * whose payment is cash-due — booked or already done but not yet
   * marked paid. Free lessons (price £0) and card-paid lessons
   * contribute 0. Uses the stored priceGbp, so it stays right when
   * lessons stop being free. */
  upcomingCostGbp: number;
  /** What the pupil has paid so far: the stored price of lessons
   * with paymentStatus "paid" (any status except cancelled), plus
   * money paid for blocks of lessons. Block-paid lessons store
   * price £0 — the money was taken when the block was bought, and
   * counting both would double-count it. */
  paidTotalGbp: number;
  /** Block hours the pupil still has to take, in minutes (the
   * hours-ledger balance). 0 when they have no block. */
  hoursStillToTakeMinutes: number;
}

/**
 * Per-pupil lesson totals, from that pupil's lessons. Cancelled
 * lessons count for nothing. All money comes from the lessons'
 * stored priceGbp plus block purchases — never a hard-coded price.
 * The block figures come from the hours ledger (lib/data.ts
 * getBlockPaidGbp / getHoursBalanceMinutes); callers that only
 * have lessons get zeros for them.
 */
export function pupilStats(
  lessons: Lesson[],
  block?: { blockPaidGbp?: number; hoursBalanceMinutes?: number },
): PupilStats {
  let bookedMinutes = 0;
  let doneMinutes = 0;
  let upcomingCostGbp = 0;
  let paidTotalGbp = block?.blockPaidGbp ?? 0;
  for (const lesson of lessons) {
    if (lesson.status === "cancelled") continue;
    if (lesson.status === "booked") {
      bookedMinutes += lesson.durationMinutes;
    } else if (lesson.status === "completed") {
      doneMinutes += lesson.durationMinutes;
    }
    // Cash still owed, whether the lesson is still booked or already
    // done — it leaves "coming up" only once marked paid.
    if (lesson.paymentStatus === "cash-due") {
      upcomingCostGbp += lesson.priceGbp;
    }
    if (lesson.paymentStatus === "paid") {
      paidTotalGbp += lesson.priceGbp;
    }
  }
  return {
    bookedMinutes,
    doneMinutes,
    upcomingCostGbp,
    paidTotalGbp,
    hoursStillToTakeMinutes: block?.hoursBalanceMinutes ?? 0,
  };
}
