import { NextResponse } from "next/server";
import { addHourCredit, findUserByEmail, getHoursBalanceMinutes, getLessons, getOpenDays, getBlockedTimes, getUsers, updateLesson, updateUser } from "../../../lib/data";
import { blocksForDate, checkSlot, dayInfoForDate, getWorkShifts, prepareTravelMinutes, shiftsForDate, toMinutes } from "../../../lib/availability";
import { deleteBookedLessonEvent, isBookedLessonsConfigured, updateBookedLessonEvent } from "../../../lib/google-calendar";
import { createBookedLesson, syncLessonToCalendar } from "../../../lib/bookings";
import { sendLessonEmails } from "../../../lib/email";
import { sendLessonPush } from "../../../lib/push";
import { notifyAmendedLessonSlotOpened, notifyCancelledLessonSlotOpened } from "../../../lib/slot-alerts";
import type { User } from "../../../lib/types";
import { theoryExpiryDate, theoryExpired, daysUntilTheoryExpiry } from "../../../lib/theory";

/**
 * GET /api/pupil?pupilId=… — one pupil's record, with the computed
 * theory expiry date. A pupil sees only their own record (the
 * licence page passes the signed-in pupil's id); an instructor
 * passes the pupil they are looking at. There is no default pupil
 * any more — the demo pupil the old code fell back to is gone.
 * In production, take the pupil id from the Auth.js session.
 *
 * PATCH /api/pupil — update the pupil's details.
 * Body: { pupilId?, name?, homeAddress?, savedAddresses?,
 *         theoryPassDate?, drivingTestDateTime?,
 *         licenceChecked?, visionChecked?, checkedBy? }
 * - name: non-empty string, if provided.
 * - homeAddress: non-empty string, if provided.
 * - savedAddresses: array of { label, address } with a non-empty
 *   address on each entry, if provided.
 * - theoryPassDate: "YYYY-MM-DD", must not be in the future.
 * - drivingTestDateTime: "YYYY-MM-DDTHH:MM" (minute precision).
 *   Only accepted once a theory pass date is on record (in the
 *   body or already saved), and must be on/after the pass date.
 * - licenceChecked / visionChecked: instructor-only tickboxes.
 *   In production, take the instructor id from the Auth.js
 *   session and reject the request if the caller is not an
 *   instructor for that pupil — never trust a role from the body.
 *   Setting a check records when and by whom; unticking clears it.
 */

/** 3-hour test window starting 1 hour before the test. */
function testWindow(drivingTestDateTime: string) {
  const [date, time] = drivingTestDateTime.split("T");
  // Round start DOWN to nearest 15 min: pupil always gets at
  // least the full hour before the test, diary stays tidy.
  const startMinutes = Math.floor((toMinutes(time || "09:00") - 60) / 15) * 15;
  const fmt = (m: number) => `${String(Math.floor(m / 60) % 24).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
  return { date, startTime: fmt(startMinutes), startMinutes };
}

function withTheory(pupil: User) {
  const { passwordHash: _passwordHash, ...safe } = pupil;
  return {
    ...safe,
    theoryExpiryDate: theoryExpiryDate(pupil.theoryPassDate),
    theoryExpired: theoryExpired(pupil.theoryPassDate),
    daysUntilTheoryExpiry: daysUntilTheoryExpiry(pupil.theoryPassDate),
  };
}

export async function GET(req: Request) {
  const pupilId = new URL(req.url).searchParams.get("pupilId");
  if (!pupilId) return NextResponse.json({ error: "pupilId is required." }, { status: 400 });
  const users = await getUsers();
  const pupil = users.find((u) => u.id === pupilId && u.role === "pupil");
  if (!pupil) return NextResponse.json({ error: "No pupil found." }, { status: 404 });
  return NextResponse.json({ pupil: withTheory(pupil) });
}

export async function PATCH(req: Request) {
  const body = await req.json().catch(() => ({}));
  const { pupilId, name, email, mobile, homeAddress, savedAddresses, theoryPassDate, drivingTestDateTime, licenceChecked, visionChecked, checkedBy, ownCarTest } = body as {
    ownCarTest?: boolean;
    pupilId?: string;
    name?: string;
    email?: string;
    mobile?: string;
    homeAddress?: string;
    savedAddresses?: { label?: string; address?: string }[];
    theoryPassDate?: string | null;
    drivingTestDateTime?: string | null;
    licenceChecked?: boolean;
    visionChecked?: boolean;
    checkedBy?: string;
  };
  const users = await getUsers();
  const pupil = users.find((u) => u.id === pupilId && u.role === "pupil");
  if (!pupil) return NextResponse.json({ error: "Pupil not found." }, { status: 404 });

  const patch: Parameters<typeof updateUser>[1] = {};
  const today = new Date().toISOString().slice(0, 10);

  if (name !== undefined) {
    if (!name || !name.trim()) {
      return NextResponse.json({ error: "Full name cannot be blank." }, { status: 400 });
    }
    patch.name = name.trim();
  }
  if (email !== undefined) {
    const cleanEmail = (email || "").trim().toLowerCase();
    if (cleanEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      return NextResponse.json({ error: "That email address does not look right — check it or leave it blank." }, { status: 400 });
    }
    if (cleanEmail && cleanEmail !== (pupil.email || "").toLowerCase()) {
      const other = await findUserByEmail(cleanEmail);
      if (other && other.id !== pupil.id) {
        return NextResponse.json({ error: "Another account already uses that email address." }, { status: 409 });
      }
    }
    // Empty string clears to NULL (no email on record yet).
    patch.email = cleanEmail as User["email"];
  }
  if (mobile !== undefined) {
    const cleanMobile = (mobile || "").trim();
    if (cleanMobile && !/^[+0-9][0-9\s()-]{6,19}$/.test(cleanMobile)) {
      return NextResponse.json({ error: "That mobile number does not look right — check it or leave it blank." }, { status: 400 });
    }
    patch.mobile = cleanMobile || undefined;
    if (!cleanMobile) patch.mobile = null as unknown as string;
  }
  if (homeAddress !== undefined) {
    // Optional since manual add (Jan 2027) — blank clears it;
    // booking still needs pickup/drop-off entered at booking.
    patch.homeAddress = (homeAddress || "").trim() || (null as unknown as string);
  }
  if (savedAddresses !== undefined) {
    if (!Array.isArray(savedAddresses)) {
      return NextResponse.json({ error: "Saved addresses must be a list." }, { status: 400 });
    }
    const cleaned = savedAddresses.map((a) => ({
      label: (a.label || "").trim() || "Saved",
      address: (a.address || "").trim(),
    }));
    if (cleaned.some((a) => !a.address)) {
      return NextResponse.json({ error: "Each saved address needs an address." }, { status: 400 });
    }
    patch.savedAddresses = cleaned;
  }

  if (theoryPassDate !== undefined) {
    if (theoryPassDate && !/^\d{4}-\d{2}-\d{2}$/.test(theoryPassDate)) {
      return NextResponse.json({ error: "Theory pass date must be YYYY-MM-DD." }, { status: 400 });
    }
    if (theoryPassDate && theoryPassDate > today) {
      return NextResponse.json({ error: "Theory pass date cannot be in the future." }, { status: 400 });
    }
    patch.theoryPassDate = theoryPassDate || null;
    // Clearing the theory pass also clears the practical test date.
    if (!theoryPassDate) patch.drivingTestDateTime = null;
  }

  const effectivePassDate = patch.theoryPassDate !== undefined ? patch.theoryPassDate : pupil.theoryPassDate;
  if (drivingTestDateTime !== undefined) {
    if (drivingTestDateTime) {
      if (!effectivePassDate) {
        return NextResponse.json({ error: "Add your theory pass date first — you can only book a practical test once you have passed your theory." }, { status: 400 });
      }
      if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(drivingTestDateTime)) {
        return NextResponse.json({ error: "Test date and time must be YYYY-MM-DDTHH:MM." }, { status: 400 });
      }
      if (drivingTestDateTime.slice(0, 10) < effectivePassDate) {
        return NextResponse.json({ error: "Your practical test cannot be before your theory pass date." }, { status: 400 });
      }
    }
    patch.drivingTestDateTime = drivingTestDateTime || null;
  }

  const now = new Date().toISOString();
  if (licenceChecked !== undefined) {
    patch.licenceCheckedAt = licenceChecked ? now : null;
    patch.licenceCheckedBy = licenceChecked ? (checkedBy || "Mark") : undefined;
  }
  if (visionChecked !== undefined) {
    patch.visionCheckedAt = visionChecked ? now : null;
    patch.visionCheckedBy = visionChecked ? (checkedBy || "Mark") : undefined;
  }

  // Test-date changes move/cancel any booked test slot (Mark,
  // 2026-12-13): clearing the date cancels the booking (hours
  // refunded, calendar event deleted, emails sent); moving the
  // date moves the booking if the new window is free — if it
  // clashes, nothing changes and the pupil is told why.
  const oldTest = pupil.drivingTestDateTime || null;
  const newTest = patch.drivingTestDateTime !== undefined ? patch.drivingTestDateTime : oldTest;
  let testBooking: "cancelled" | "moved" | "booked" | "clash" | null = null;
  if (newTest !== oldTest) {
    const bookedTests = (await getLessons()).filter(
      (l) => l.pupilId === pupil.id && l.isTest && l.status === "booked",
    );
    if (bookedTests.length > 0 && newTest) {
      const win = testWindow(newTest);
      const dayLessons = (await getLessons()).filter(
        (l) => l.date === win.date && l.status === "booked" && !bookedTests.some((b) => b.id === l.id),
      );
      const moveOpts = { durationMinutes: 180, pickup: pupil.homeAddress || "", dropoff: pupil.homeAddress || "", pupilId: pupil.id, allowOutsideTeachingHours: true };
      let rotaEntries;
      try {
        rotaEntries = await getWorkShifts(win.date, win.date);
      } catch {
        return NextResponse.json(
          { error: "Availability could not be checked just now — your test date and booking are unchanged. Please try again in a moment." },
          { status: 503 },
        );
      }
      const check = checkSlot(win.startMinutes, 180, dayLessons,
        shiftsForDate(win.date, rotaEntries),
        {
          ...moveOpts,
          travelMinutes: await prepareTravelMinutes(moveOpts, dayLessons),
          // Connecteam rule applies to test days too, beyond the
          // 14-day window: the day needs a shift, a rest entry,
          // or Mark's open mark.
          dayBookable: dayInfoForDate(
            win.date, rotaEntries, new Set((await getOpenDays()).map((o) => o.date)),
          ).bookable,
        },
        blocksForDate(win.date, await getBlockedTimes()));
      if (!check.available) {
        return NextResponse.json(
          { error: `Your booked test slot cannot move to the new test time — it clashes with your instructor's diary${check.reason ? `: ${check.reason}` : ""}. Your test date and booking are unchanged; please message your instructor.` },
          { status: 409 },
        );
      }
    }
    const updatedFirst = await updateUser(pupil.id, patch);
    if (!updatedFirst) return NextResponse.json({ error: "Pupil not found." }, { status: 404 });
    for (const lesson of bookedTests) {
      if (!newTest) {
        const cancelled = await updateLesson(lesson.id, { status: "cancelled" });
        const drawn = lesson.paymentMethod === "block" ? lesson.hoursDrawnMinutes || 150 : 0;
        if (drawn > 0) {
          await addHourCredit({
            id: `hours-${Date.now()}-${lesson.id}`, pupilId: pupil.id, minutes: drawn,
            amountGbp: 0, kind: "refund", lessonId: lesson.id,
            note: "Test date cleared — test slot cancelled, hours refunded",
            createdAt: new Date().toISOString(),
          });
        }
        if (isBookedLessonsConfigured() && lesson.googleEventId) {
          await deleteBookedLessonEvent(lesson.googleEventId).catch(() => undefined);
        }
        if (cancelled) { await sendLessonEmails("cancelled", cancelled).catch(() => undefined); await sendLessonPush("cancelled", cancelled).catch(() => undefined); await notifyCancelledLessonSlotOpened(cancelled).catch(() => undefined); }
        testBooking = "cancelled";
      } else {
        const win = testWindow(newTest);
        const moved = await updateLesson(lesson.id, { date: win.date, startTime: win.startTime, durationMinutes: 180 });
        if (moved && isBookedLessonsConfigured()) {
          try {
            if (moved.googleEventId) await updateBookedLessonEvent(moved.googleEventId, moved);
            else await syncLessonToCalendar(moved);
          } catch { /* calendar best-effort */ }
        }
        if (moved) { await sendLessonEmails("amended", moved).catch(() => undefined); await sendLessonPush("amended", moved).catch(() => undefined); await notifyAmendedLessonSlotOpened(lesson, moved).catch(() => undefined); }
        testBooking = "moved";
      }
    }
    // Auto-book (Mark, 2026-12-13): saving a test date books the
    // 3-hour slot straight away when the window is free. A clash
    // still saves the date; the pupil is told to message Mark.
    if (newTest && bookedTests.length === 0) {
      const win = testWindow(newTest);
      const balance = await getHoursBalanceMinutes(pupil.id);
      const result = await createBookedLesson({
        date: win.date, startTime: win.startTime, durationMinutes: 180,
        pickup: pupil.homeAddress || "", dropoff: pupil.homeAddress || "",
        paymentMethod: balance > 0 ? "block" : "cash",
        ownCar: Boolean(ownCarTest), isTest: true, pupilId: pupil.id,
      });
      testBooking = "error" in result ? "clash" : "booked";
    }
    return NextResponse.json({ pupil: withTheory(updatedFirst), testBooking });
  }

  const updated = await updateUser(pupil.id, patch);
  if (!updated) return NextResponse.json({ error: "Pupil not found." }, { status: 404 });
  return NextResponse.json({ pupil: withTheory(updated), testBooking });
}
