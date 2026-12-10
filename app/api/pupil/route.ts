import { NextResponse } from "next/server";
import { getUsers, updateUser } from "../../../lib/data";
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
 * PATCH /api/pupil — update the pupil's theory / test / checks.
 * Body: { pupilId?, theoryPassDate?, drivingTestDateTime?,
 *         licenceChecked?, visionChecked?, checkedBy? }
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
function withTheory(pupil: User) {
  return {
    ...pupil,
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
  const { pupilId, theoryPassDate, drivingTestDateTime, licenceChecked, visionChecked, checkedBy } = body as {
    pupilId?: string;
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

  if (theoryPassDate !== undefined) {
    if (theoryPassDate && !/^\d{4}-\d{2}-\d{2}$/.test(theoryPassDate)) {
      return NextResponse.json({ error: "Theory pass date must be YYYY-MM-DD." }, { status: 400 });
    }
    if (theoryPassDate && theoryPassDate > today) {
      return NextResponse.json({ error: "Theory pass date cannot be in the future." }, { status: 400 });
    }
    patch.theoryPassDate = theoryPassDate || undefined;
    // Clearing the theory pass also clears the practical test date.
    if (!theoryPassDate) patch.drivingTestDateTime = undefined;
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
    patch.drivingTestDateTime = drivingTestDateTime || undefined;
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

  const updated = await updateUser(pupil.id, patch);
  if (!updated) return NextResponse.json({ error: "Pupil not found." }, { status: 404 });
  return NextResponse.json({ pupil: withTheory(updated) });
}
