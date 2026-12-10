import { getPupilPrices as getPupilPricesDb, setPupilPriceDb } from "./data";
import { getInstructorStatus } from "./data";

/**
 * Pricing — standard prices, plus per-pupil custom prices.
 *
 * Standard (set by Mark, 2026-12-09):
 *   60 minutes  — £40
 *   90 minutes  — £60
 *   120 minutes — £80
 *
 * An instructor can set a custom price for an individual pupil, for
 * any duration. A custom price always wins over the standard price
 * for that pupil. Leave a duration blank to use the standard price.
 *
 * Custom prices live in Postgres (pupil_prices table, lib/data.ts),
 * so they survive deploys and are shared by every server copy.
 *
 * FREE LESSONS: while the instructor status is "free" (Mark trains
 * to become an ADI and holds no trainee licence yet), every lesson
 * costs £0 — no card payment, no cash due. The price functions
 * return 0 in that case, so the booking flow, the dashboard and the
 * calendar event all agree that the lesson is free. Custom prices
 * are kept in the database and apply again once the status moves
 * to trainee or ADI.
 */
export const STANDARD_PRICES: Record<number, number> = {
  60: 40,
  90: 60,
  120: 80,
};

export const LESSON_DURATIONS = [
  { minutes: 60, label: "1 hour", priceGbp: 40 },
  { minutes: 90, label: "1.5 hours", priceGbp: 60 },
  { minutes: 120, label: "2 hours", priceGbp: 80 },
] as const;

export type DurationMinutes = 60 | 90 | 120;

export function standardPrice(durationMinutes: number): number {
  return STANDARD_PRICES[durationMinutes] ?? 40;
}

export async function getPriceGbp(pupilId: string | undefined, durationMinutes: number): Promise<number> {
  if ((await getInstructorStatus()) === "free") return 0;
  if (pupilId) {
    const custom = (await getPupilPricesDb(pupilId))[durationMinutes];
    if (typeof custom === "number" && custom >= 0) return custom;
  }
  return standardPrice(durationMinutes);
}

export async function getPupilPrices(pupilId: string): Promise<Record<number, number>> {
  if ((await getInstructorStatus()) === "free") {
    return { 60: 0, 90: 0, 120: 0 };
  }
  const custom = await getPupilPricesDb(pupilId);
  return {
    60: custom[60] ?? STANDARD_PRICES[60],
    90: custom[90] ?? STANDARD_PRICES[90],
    120: custom[120] ?? STANDARD_PRICES[120],
  };
}

export async function setPupilPrice(
  pupilId: string,
  durationMinutes: number,
  priceGbp: number | null,
): Promise<void> {
  await setPupilPriceDb(pupilId, durationMinutes, priceGbp);
}
