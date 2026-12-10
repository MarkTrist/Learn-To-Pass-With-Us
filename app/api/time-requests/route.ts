import { NextResponse } from "next/server";
import { addTimeRequest, getTimeRequests, getUserById } from "../../../lib/data";
import type { TimeRequest } from "../../../lib/types";

/** GET /api/time-requests — list requests (instructor view, demo). */
export async function GET() {
  const requests = await getTimeRequests();
  return NextResponse.json({ requests });
}

/**
 * POST /api/time-requests — pupil asks for another time when no
 * slot is available. Body: { date, preferredTime?, durationMinutes,
 * pickup, dropoff, note?, pupilId? } — the pupil id comes from the
 * signed-in pupil; requests belong to a real pupil, not the demo one.
 */
export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));
  const { date, preferredTime, durationMinutes, pickup, dropoff, note, pupilId } = body as {
    date?: string; preferredTime?: string; durationMinutes?: number;
    pickup?: string; dropoff?: string; note?: string; pupilId?: string;
  };
  if (!date || !pickup || !dropoff) {
    return NextResponse.json({ error: "Date, pickup address and drop-off address are required." }, { status: 400 });
  }
  const pupilUser = pupilId ? await getUserById(pupilId) : undefined;
  if (!pupilUser || pupilUser.role !== "pupil") {
    return NextResponse.json({ error: "Please log in as a pupil to send a request." }, { status: 401 });
  }
  const r: TimeRequest = {
    id: `req-${Date.now()}`,
    pupilId: pupilUser.id,
    pupilName: pupilUser.name,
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
