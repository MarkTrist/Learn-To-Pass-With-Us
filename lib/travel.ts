/**
 * Travel time between lessons.
 *
 * Mark's rule (2026-12-09): availability depends on how long it takes
 * to get from the previous lesson to the next one, with a maximum of
 * 30 minutes' driving between lessons / addresses. There is a flat
 * 30-minute gap between lessons for different pupils (see
 * lib/availability.ts), and the drive must fit inside that gap.
 * For the same pupil the drive is the only gap required.
 *
 * This file is a DEMO estimator. It has no routing data, so it estimates
 * from the addresses themselves:
 *   - identical address (after normalising) ......... 0 min
 *   - same postcode area / same town word .......... 15 min
 *   - otherwise .................................... 25 min
 * It never returns more than 30, so a slot is only blocked on travel
 * when the live routing replacement returns > 30 minutes.
 *
 * LIVE REPLACEMENT (production): replace estimateTravelMinutes() with
 * a call to a routing API (e.g. Google Maps Distance Matrix / Routes,
 * or OSRM) from the previous lesson's drop-off address to the next
 * lesson's pickup address, and return the driving time in minutes.
 * Keep the same function name and the MAX_TRAVEL_MINUTES cap so
 * lib/availability.ts does not need to change.
 */

export const MAX_TRAVEL_MINUTES = 30;

function normalise(address: string): string {
  return address.toLowerCase().replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim();
}

function postcodeArea(address: string): string {
  const m = normalise(address).match(/\b([a-z]{1,2}\d)\b/);
  return m ? m[1] : "";
}

export function estimateTravelMinutes(fromAddress: string, toAddress: string): number {
  const from = normalise(fromAddress || "");
  const to = normalise(toAddress || "");
  if (!from || !to) return 25; // Unknown address: assume a typical local drive.
  if (from === to) return 0;
  const fromArea = postcodeArea(from);
  const toArea = postcodeArea(to);
  if (fromArea && fromArea === toArea) return 15;
  // Same town / street word in both addresses is a rough local proxy.
  const fromWords = new Set(from.split(" ").filter((w) => w.length > 3));
  const shared = to.split(" ").some((w) => w.length > 3 && fromWords.has(w));
  if (shared) return 15;
  return 25;
}

export function travelFits(fromAddress: string, toAddress: string): boolean {
  return estimateTravelMinutes(fromAddress, toAddress) <= MAX_TRAVEL_MINUTES;
}
