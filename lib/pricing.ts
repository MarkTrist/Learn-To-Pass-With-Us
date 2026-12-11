import {
  getPupilPrices as getPupilPricesDb,
  setPupilPriceDb,
  getInstructorStatus,
  getStandardPrices,
  DEFAULT_STANDARD_PRICES,
} from "./data";

/**
 * Pricing — standard prices, plus per-pupil custom prices.
 *
 * Standard defaults (set by Mark, 2026-12-09):
 *   60 minutes  — £40
 *   90 minutes  — £60
 *   120 minutes — £80
 * Mark can adjust the standard prices in Settings once he is a
 * trainee or qualified; the saved values live in site_settings
 * (lib/data.ts getStandardPrices) and these defaults are only the
 * fallback before anything is saved.
 *
 * An instructor can set a custom price for an individual pupil, for
 * any duration. A custom price always wins over the standard price
 * for that pupil. Leave a duration blank to use the standard price.
 *
 * Custom prices live in Postgres (pupil_prices table, lib/data.ts),
 * so they survive deploys and are shared by every server copy.
 *
 * BLOCK OF 10 LESSONS: a pupil can buy 10 hours up front at 10%
 * off the hourly rate (their effective 1-hour price — custom if
 * set, otherwise standard). The hours sit as a balance and booking
 * draws from it (see HourCredit in lib/types.ts, lib/hours via
 * lib/data.ts). The 10% discount is fixed — Mark does not adjust
 * it; the block price follows the hourly rate he inputs.
 *
 * FREE LESSONS: while the instructor status is "free" (Mark trains
 * to become an ADI and holds no trainee licence yet), every lesson
 * costs £0 — no card payment, no cash due. The lesson price
 * functions return 0 in that case, so the booking flow, the
 * dashboard and the calendar event all agree that the lesson is
 * free. Custom prices are kept in the database and apply again
 * once the status moves to trainee or ADI.
 *
 * A block of 10 lessons is added FREE while lessons are free
 * (Mark's decision, 2026-12-11): the pupil banks 10 hours and
 * books against them, and can add another once those are used
 * up. Hours already banked stay usable after he qualifies; from
 * then on new blocks are bought at 10% off the hourly rate. The
 * block price is still worked out from the would-be hourly rate
 * while free, so the site can show what it will cost later —
 * see getHourlyRateGbp.
 */
export const STANDARD_PRICES: Record<number, number> = { ...DEFAULT_STANDARD_PRICES };

export const LESSON_DURATIONS = [
  { minutes: 60, label: "1 hour", priceGbp: 40 },
  { minutes: 90, label: "1.5 hours", priceGbp: 60 },
  { minutes: 120, label: "2 hours", priceGbp: 80 },
] as const;

export type DurationMinutes = 60 | 90 | 120;

/** Minutes in a block of 10 lessons (10 hours). */
export const BLOCK_MINUTES = 600;
/** Fixed block discount: 10% off the hourly rate. */
export const BLOCK_DISCOUNT = 0.1;

/** Block price from an hourly rate: 10 hours at 10% off.
 * Whole pounds whenever the hourly rate is (10 × rate × 0.9). */
export function blockPriceForHourlyRate(hourlyRateGbp: number): number {
  return Math.round((BLOCK_MINUTES / 60) * hourlyRateGbp * (1 - BLOCK_DISCOUNT));
}

export async function getPriceGbp(pupilId: string | undefined, durationMinutes: number): Promise<number> {
  if ((await getInstructorStatus()) === "free") return 0;
  if (pupilId) {
    const custom = (await getPupilPricesDb(pupilId))[durationMinutes];
    if (typeof custom === "number" && custom >= 0) return custom;
  }
  const standard = await getStandardPrices();
  return standard[durationMinutes] ?? DEFAULT_STANDARD_PRICES[60];
}

export async function getPupilPrices(pupilId: string): Promise<Record<number, number>> {
  if ((await getInstructorStatus()) === "free") {
    return { 60: 0, 90: 0, 120: 0 };
  }
  const [custom, standard] = await Promise.all([
    getPupilPricesDb(pupilId),
    getStandardPrices(),
  ]);
  return {
    60: custom[60] ?? standard[60],
    90: custom[90] ?? standard[90],
    120: custom[120] ?? standard[120],
  };
}

/** The pupil's hourly rate (effective 1-hour price: custom if set,
 * otherwise standard), IGNORING the free status. Used for block
 * pricing: a block bought while lessons are free banks hours at
 * the rate that will apply once charging starts. */
export async function getHourlyRateGbp(pupilId: string): Promise<number> {
  const [custom, standard] = await Promise.all([
    getPupilPricesDb(pupilId),
    getStandardPrices(),
  ]);
  return custom[60] ?? standard[60] ?? DEFAULT_STANDARD_PRICES[60];
}

/** What a block of 10 lessons costs this pupil: 10 hours at 10%
 * off their hourly rate. Priced the same whether lessons are
 * currently free or charged for. */
export async function getBlockPriceGbp(pupilId: string): Promise<number> {
  const hourlyRate = await getHourlyRateGbp(pupilId);
  return blockPriceForHourlyRate(hourlyRate);
}

export async function setPupilPrice(
  pupilId: string,
  durationMinutes: number,
  priceGbp: number | null,
): Promise<void> {
  await setPupilPriceDb(pupilId, durationMinutes, priceGbp);
}

/**
 * Price of the paid remainder of a split lesson: the minutes not
 * covered by banked hours, charged at the pupil's hourly rate
 * (custom 1-hour price if set, else standard), pro-rata and
 * rounded to whole pounds. E.g. 60 uncovered minutes at £40/hr
 * = £40; 30 uncovered = £20. £0 while lessons are free.
 */
export async function getRemainderPriceGbp(pupilId: string, remainderMinutes: number): Promise<number> {
  if (remainderMinutes <= 0) return 0;
  if ((await getInstructorStatus()) === "free") return 0;
  const hourly = await getHourlyRateGbp(pupilId);
  return Math.round((hourly * remainderMinutes) / 60);
}
