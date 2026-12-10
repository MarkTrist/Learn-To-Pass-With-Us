import { NextResponse } from "next/server";
import { getAvailability } from "../../../lib/availability";
import { isLiveCalendarConfigured } from "../../../lib/google-calendar";

/**
 * GET /api/availability?duration=60&pickup=...&dropoff=...&pupilId=...
 * Slots are calculated AFTER the pupil enters pickup and drop-off
 * addresses, because availability depends on travel time from the
 * previous lesson and to the next one (max 30 min), plus the
 * flat 30-minute gap between lessons — see lib/availability.ts.
 */
export async function GET(req: Request) {
  const url = new URL(req.url);
  const duration = Number(url.searchParams.get("duration") || "60") || 60;
  const pickup = url.searchParams.get("pickup") || undefined;
  const dropoff = url.searchParams.get("dropoff") || undefined;
  const pupilId = url.searchParams.get("pupilId") || undefined;
  const slots = await getAvailability(14, { durationMinutes: duration, pickup, dropoff, pupilId });
  // "google-calendar" only when the live rota is actually being
  // read; otherwise the demo rota fallback (see lib/availability.ts).
  const live = isLiveCalendarConfigured();
  return NextResponse.json({ slots, source: live ? "google-calendar" : "demo-fallback", durationMinutes: duration });
}
