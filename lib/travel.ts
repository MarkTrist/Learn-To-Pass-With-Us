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
 * Live routing (2026-12-17): getTravelMinutes() asks the Google
 * Routes API (computeRoutes, Essentials tier — TRAFFIC_UNAWARE, so
 * it stays in the 10,000 free checks/month allowance) for the real
 * driving time, adds a 5-minute buffer (park, breathe, write notes —
 * Google is optimistic), and caches the result in memory keyed by
 * the normalised address pair.
 *
 * Fallback: if GOOGLE_MAPS_SERVER_API_KEY is not set, the API
 * errors, or it takes longer than ~3 seconds, the old address
 * estimator below is used instead, so booking never breaks:
 *   - identical address (after normalising) ......... 0 min
 *   - same postcode area / same town word .......... 15 min
 *   - otherwise .................................... 25 min
 * The estimator never returns more than 30, so a slot is only
 * blocked on travel when live routing returns > 30 minutes
 * (including the buffer).
 *
 * The key is read from a server-only env var (no NEXT_PUBLIC_
 * prefix) and this module is only imported by server code, so the
 * key never reaches the browser.
 */

export const MAX_TRAVEL_MINUTES = 30;
export const TRAVEL_BUFFER_MINUTES = 5;

const ROUTES_TIMEOUT_MS = 3000;
const CACHE_TTL_MS = 24 * 60 * 60 * 1000; // Live results: a day.
const FALLBACK_CACHE_TTL_MS = 5 * 60 * 1000; // Don't hammer a failing API.
const CACHE_MAX_ENTRIES = 500;

function normalise(address: string): string {
  return address.toLowerCase().replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim();
}

function postcodeArea(address: string): string {
  const m = normalise(address).match(/\b([a-z]{1,2}\d)\b/);
  return m ? m[1] : "";
}

/** Cache/lookup key for an address pair (shared with availability). */
export function travelKey(fromAddress: string, toAddress: string): string {
  return `${normalise(fromAddress || "")}->${normalise(toAddress || "")}`;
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

const cache = new Map<string, { minutes: number; expiresAt: number }>();

function cacheGet(key: string): number | undefined {
  const hit = cache.get(key);
  if (!hit) return undefined;
  if (hit.expiresAt < Date.now()) {
    cache.delete(key);
    return undefined;
  }
  return hit.minutes;
}

function cacheSet(key: string, minutes: number, ttlMs: number) {
  if (cache.size >= CACHE_MAX_ENTRIES) {
    // Drop the oldest entry (Map keeps insertion order).
    const oldest = cache.keys().next().value;
    if (oldest) cache.delete(oldest);
  }
  cache.set(key, { minutes, expiresAt: Date.now() + ttlMs });
}

/**
 * Real driving time in minutes (plus buffer) from the Google
 * Routes API, or the estimator fallback. Never throws.
 */
export async function getTravelMinutes(fromAddress: string, toAddress: string): Promise<number> {
  const from = (fromAddress || "").trim();
  const to = (toAddress || "").trim();
  if (!from || !to) return estimateTravelMinutes(from, to);
  if (normalise(from) === normalise(to)) return 0;

  const key = travelKey(from, to);
  const cached = cacheGet(key);
  if (cached !== undefined) return cached;

  const apiKey = process.env.GOOGLE_MAPS_SERVER_API_KEY;
  if (!apiKey) return estimateTravelMinutes(from, to);

  try {
    const res = await fetch("https://routes.googleapis.com/directions/v2:computeRoutes", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Goog-Api-Key": apiKey,
        "X-Goog-FieldMask": "routes.duration",
      },
      body: JSON.stringify({
        origin: { address: from },
        destination: { address: to },
        travelMode: "DRIVE",
        // Essentials tier (10k free/month): no live traffic.
        routingPreference: "TRAFFIC_UNAWARE",
      }),
      signal: AbortSignal.timeout(ROUTES_TIMEOUT_MS),
    });
    if (!res.ok) throw new Error(`Routes API HTTP ${res.status}`);
    const data = (await res.json()) as { routes?: { duration?: string }[] };
    const duration = data.routes?.[0]?.duration; // e.g. "1234s"
    const seconds = duration ? Number.parseInt(duration, 10) : NaN;
    if (!Number.isFinite(seconds) || seconds < 0) throw new Error("Routes API: no duration");
    const minutes = Math.ceil(seconds / 60) + TRAVEL_BUFFER_MINUTES;
    cacheSet(key, minutes, CACHE_TTL_MS);
    return minutes;
  } catch (err) {
    console.warn(
      "[travel] Google Routes lookup failed, using estimator fallback:",
      err instanceof Error ? err.message : err,
    );
    const minutes = estimateTravelMinutes(from, to);
    cacheSet(key, minutes, FALLBACK_CACHE_TTL_MS);
    return minutes;
  }
}

export function travelFits(fromAddress: string, toAddress: string): boolean {
  return estimateTravelMinutes(fromAddress, toAddress) <= MAX_TRAVEL_MINUTES;
}
