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
 * Demo store only: custom prices live in lib/data.ts (in-memory).
 * In production, move them to the same database as users/lessons.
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

/** Custom prices are stored as pupilId -> { durationMinutes: priceGbp }. */
export const pupilCustomPrices: Record<string, Record<number, number>> = {};

export function getPriceGbp(pupilId: string | undefined, durationMinutes: number): number {
  if (pupilId) {
    const custom = pupilCustomPrices[pupilId]?.[durationMinutes];
    if (typeof custom === "number" && custom >= 0) return custom;
  }
  return standardPrice(durationMinutes);
}

export function getPupilPrices(pupilId: string): Record<number, number> {
  const custom = pupilCustomPrices[pupilId] || {};
  return {
    60: custom[60] ?? STANDARD_PRICES[60],
    90: custom[90] ?? STANDARD_PRICES[90],
    120: custom[120] ?? STANDARD_PRICES[120],
  };
}

export function setPupilPrice(pupilId: string, durationMinutes: number, priceGbp: number | null): void {
  if (!pupilCustomPrices[pupilId]) pupilCustomPrices[pupilId] = {};
  if (priceGbp === null) {
    delete pupilCustomPrices[pupilId][durationMinutes];
  } else {
    pupilCustomPrices[pupilId][durationMinutes] = priceGbp;
  }
}
