import { NextResponse } from "next/server";
import { addTimeRequest, getTimeRequests } from "../../../lib/data";
import type { TimeRequest } from "../../../lib/types";

/** GET /api/time-requests — list requests (instructor view, demo). */
export async function GET() {
  const requests = await getTimeRequests();
  return NextResponse.json({ requests });
}

/**
 * POST /api/time-requests — pupil asks for another time when no
 * slot is available. Body: { date, preferredTime?, durationMinutes,
 * pickup, dropoff, note? }
 */
export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));
  const { date, preferredTime, durationMinutes, pickup, dropoff, note } = body as {
    date?: string; preferredTime?: string; durationMinutes?: number;
    pickup?: string; dropoff?: string; note?: string;
  };
  if (!date || !pickup || !dropoff) {
    return NextResponse.json({ error: "Date, pickup address and drop-off address are required." }, { status: 400 });
  }
  const r: TimeRequest = {
    id: `req-${Date.now()}`,
    pupilId: "pupil-1",
    pupilName: "Demo Pupil",
    date,
    preferredTime,
    durationMinutes: [60, 90, 120].includes(Number(durationMinutes)) ? Number(durationMinutes) : 60,
    pickup,
    dropoff,
    note,
    status: "pending",
    createdAt: new Date().toISOString(),
  };
  await addTimeRequest(r);
  return NextResponse.json({ request: r }, { status: 201 });
}
