import { NextResponse } from "next/server";
import { getCarDetails, setCarDetails, getUserById, type CarDetails } from "../../../lib/data";

/**
 * Tuition car details for temporary learner insurance.
 * GET  /api/car-details?userId=... — signed-in pupils/instructor only.
 * POST /api/car-details — instructor edits (Settings page).
 * Deliberately NOT part of public /api/settings: the registration
 * is for pupils arranging cover, not for the open internet.
 * NOTE (demo auth, same as other routes): trusts the user id after
 * checking that user exists (and is instructor for writes).
 */
export async function GET(req: Request) {
  const userId = new URL(req.url).searchParams.get("userId") || "";
  const user = userId ? await getUserById(userId) : undefined;
  if (!user || (user.role === "pupil" && user.archivedAt)) {
    return NextResponse.json({ error: "Please log in to see the car details." }, { status: 401 });
  }
  return NextResponse.json({ carDetails: await getCarDetails() });
}

export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));
  const instructor = body.instructorId ? await getUserById(String(body.instructorId)) : undefined;
  if (!instructor || instructor.role !== "instructor") {
    return NextResponse.json({ error: "Only the instructor can edit car details." }, { status: 403 });
  }
  const clean = (v: unknown, max = 300) => (typeof v === "string" ? v.trim().slice(0, max) : "");
  const details: CarDetails = {
    makeModel: clean(body.makeModel), colour: clean(body.colour, 60),
    year: clean(body.year, 10), transmission: clean(body.transmission, 60),
    registration: clean(body.registration, 20).toUpperCase().replace(/\s+/g, ""),
    modifications: clean(body.modifications, 1000), supervisor: clean(body.supervisor, 500),
  };
  if (!details.makeModel || !details.registration) {
    return NextResponse.json({ error: "Car make/model and registration are required." }, { status: 400 });
  }
  return NextResponse.json({ carDetails: await setCarDetails(details) });
}
