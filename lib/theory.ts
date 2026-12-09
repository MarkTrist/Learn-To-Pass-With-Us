/**
 * Theory test — pass date, expiry and practical test.
 *
 * A theory test pass is valid for 2 years. The expiry date is the
 * pass date + 2 years (same calendar date; a 29 Feb pass expires
 * on 28 Feb two years later, since that year has no 29 Feb).
 */

/** "YYYY-MM-DD" -> expiry "YYYY-MM-DD" (pass date + 2 years), or null. */
export function theoryExpiryDate(passDate: string | undefined | null): string | null {
  if (!passDate || !/^\d{4}-\d{2}-\d{2}$/.test(passDate)) return null;
  const [y, m, d] = passDate.split("-").map(Number);
  const expiry = new Date(Date.UTC(y + 2, m - 1, d));
  // Clamp 29 Feb -> 28 Feb when the expiry year is not a leap year.
  if (expiry.getUTCMonth() !== m - 1) expiry.setUTCDate(0);
  return expiry.toISOString().slice(0, 10);
}

/** True if the theory pass has expired (expiry date is before today). */
export function theoryExpired(passDate: string | undefined | null, today = new Date()): boolean {
  const expiry = theoryExpiryDate(passDate);
  if (!expiry) return false;
  return expiry < today.toISOString().slice(0, 10);
}

/** Whole days from today until the expiry date (negative if expired). */
export function daysUntilTheoryExpiry(passDate: string | undefined | null, today = new Date()): number | null {
  const expiry = theoryExpiryDate(passDate);
  if (!expiry) return null;
  const todayUtc = Date.UTC(today.getFullYear(), today.getMonth(), today.getDate());
  const [y, m, d] = expiry.split("-").map(Number);
  return Math.round((Date.UTC(y, m - 1, d) - todayUtc) / 86_400_000);
}
