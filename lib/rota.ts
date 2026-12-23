/**
 * Classifying rota calendar entries (Dec 2026).
 *
 * Mark has two rota calendars:
 * - Connecteam: shifts only (vehicle numbers). Rest/leave blank.
 * - Starline: all-day "Rest Day", "Holiday", "Bank Holiday".
 *
 * The site treats a day with nothing in either calendar as
 * blocked. A shift opens slots around it; a Rest Day or Bank
 * Holiday opens the full teaching day; a Holiday entry blocks
 * the day automatically (Mark, 2026-12-23 — saves him blocking
 * it out by hand), unless he opens that day manually on his
 * Schedule page. Sickness/absence never opens a day.
 * A "drop off" in a title is a coach movement, not a day off.
 */
export type RotaEntryKind = "shift" | "rest" | "bank-holiday" | "holiday" | "leave";

const BANK_HOLIDAY_RE = /\bbank\s+holiday\b/i;
const HOLIDAY_RE = /\bholiday\b/i;
const LEAVE_RE = /\b(annual\s+leave|leave|sick|sickness|absence|absent)\b/i;
const REST_RE = /\b(rest|day\s+off|off)\b/i;

export function classifyRotaSummary(summary: string): RotaEntryKind {
  const title = summary || "";
  if (BANK_HOLIDAY_RE.test(title)) return "bank-holiday";
  if (HOLIDAY_RE.test(title)) return "holiday";
  // Leave/sickness wins over any "off" wording in the same title.
  if (LEAVE_RE.test(title)) return "leave";
  // "Drop off" / "drop-off" is work, not a day off.
  const withoutDropOff = title.replace(/drop[-\s]?off/gi, " ");
  if (REST_RE.test(withoutDropOff)) return "rest";
  return "shift";
}
