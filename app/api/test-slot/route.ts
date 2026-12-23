export const dynamic = "force-dynamic";

import { NextResponse } from "next/server";
import { getBlockedTimes, getHoursBalanceMinutes, getLessons, getOpenDays, getUserById } from "../../../lib/data";
import { blocksForDate, checkSlot, dayInfoForDate, getWorkShifts, prepareTravelMinutes, shiftsForDate, toMinutes } from "../../../lib/availability";
import { createBookedLesson } from "../../../lib/bookings";

/**
 * Practical-test booking (Mark, 2026-12-13): when a pupil has a
 * test date/time on their licence page, block 3 hours in the diary
 * starting 1 hour before the test (warm-up, drive there, test,
 * drive back), charged as 2.5 hours. Checked against Connecteam
 * shifts (1hr buffers), existing lessons and blocked-out time —
 * including tests beyond the usual 14-day booking window.
 *
 * GET  /api/test-slot?pupilId=…  → window, availability, price info
 * POST /api/test-slot { pupilId, ownCar? } → book it
 */

function testWindow(drivingTestDateTime: string) {
  const [date, time] = drivingTestDateTime.split("T");
  // Round start DOWN to nearest 15 min: pupil always gets at
  // least the full hour before the test, diary stays tidy.
  const startMinutes = Math.floor((toMinutes(time || "09:00") - 60) / 15) * 15;
  const startTime = `${String(Math.floor(startMinutes / 60)).padStart(2, "0")}:${String(startMinutes % 60).padStart(2, "0")}`;
  const endMinutes = startMinutes + 180;
  const endTime = `${String(Math.floor(endMinutes / 60) % 24).padStart(2, "0")}:${String(endMinutes % 60).padStart(2, "0")}`;
  return { date, startTime, endTime, startMinutes };
}

async function testSlotState(pupilId: string) {
  const pupil = await getUserById(pupilId);
  if (!pupil || pupil.role !== "pupil") return { error: "Pupil not found.", status: 404 as const };
  if (!pupil.drivingTestDateTime) {
    return { error: "Add your practical test date and time first.", status: 400 as const };
  }
  const win = testWindow(pupil.drivingTestDateTime);
  const lessons = await getLessons();
  const already = lessons.find(
    (l) => l.pupilId === pupilId && l.isTest && l.status === "booked" && l.date === win.date,
  );
  const dayLessons = lessons.filter((l) => l.date === win.date && l.status === "booked");
  let rotaEntries;
  try {
    rotaEntries = await getWorkShifts(win.date, win.date);
  } catch {
    return { error: "Availability could not be checked just now — please try again in a moment.", status: 503 as const };
  }
  const dayShifts = shiftsForDate(win.date, rotaEntries);
  const dayBookable = dayInfoForDate(
    win.date, rotaEntries, new Set((await getOpenDays()).map((o) => o.date)),
  ).bookable;
  const dayBlocks = blocksForDate(win.date, await getBlockedTimes());
  const testOpts = {
    durationMinutes: 180,
    pickup: pupil.homeAddress || "",
    dropoff: pupil.homeAddress || "",
    pupilId,
    allowOutsideTeachingHours: true,
  };
  const check = checkSlot(win.startMinutes, 180, dayLessons, dayShifts,
    { ...testOpts, travelMinutes: await prepareTravelMinutes(testOpts, dayLessons), dayBookable }, dayBlocks);
  const balanceMinutes = await getHoursBalanceMinutes(pupilId);
  return {
    pupil,
    window: { date: win.date, startTime: win.startTime, endTime: win.endTime },
    testDateTime: pupil.drivingTestDateTime,
    alreadyBooked: Boolean(already),
    available: check.available && !already,
    reason: already ? "Already booked" : check.reason,
    balanceMinutes,
  };
}

export async function GET(req: Request) {
  const pupilId = new URL(req.url).searchParams.get("pupilId") || "";
  const state = await testSlotState(pupilId);
  if ("error" in state) return NextResponse.json({ error: state.error }, { status: state.status });
  const { pupil, ...rest } = state;
  return NextResponse.json(rest);
}

export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));
  const pupilId = String(body.pupilId || "");
  const state = await testSlotState(pupilId);
  if ("error" in state) return NextResponse.json({ error: state.error }, { status: state.status });
  if (state.alreadyBooked) {
    return NextResponse.json({ error: "Your test slot is already booked." }, { status: 409 });
  }
  if (!state.available) {
    return NextResponse.json(
      { error: `That test time clashes with your instructor's diary${state.reason ? `: ${state.reason}` : ""}. Please message your instructor.` },
      { status: 409 },
    );
  }
  const home = state.pupil.homeAddress || "";
  if (!home) return NextResponse.json({ error: "Add your home address in Settings first." }, { status: 400 });
  const result = await createBookedLesson({
    date: state.window.date,
    startTime: state.window.startTime,
    durationMinutes: 180,
    pickup: home,
    dropoff: home,
    // Banked hours first when there are any; otherwise cash
    // (free while lessons are free).
    paymentMethod: state.balanceMinutes > 0 ? "block" : "cash",
    ownCar: Boolean(body.ownCar),
    isTest: true,
    pupilId,
  });
  if ("error" in result) return NextResponse.json({ error: result.error }, { status: result.status });
  return NextResponse.json({ lesson: result.lesson }, { status: 201 });
}
