import { NextResponse } from "next/server";
import { getInstructorStatus, setInstructorStatus } from "../../../lib/data";
import type { InstructorStatus } from "../../../lib/types";

/**
 * GET /api/settings — the site's public settings, currently just
 * Mark's instructor qualification: free lessons while training,
 * trainee driving instructor, or fully qualified ADI. The home
 * page reads this so pupils always see the current status.
 *
 * POST /api/settings — { instructorStatus: "free" | "trainee" | "adi" }.
 * Mark moves this forward on the settings page as he qualifies.
 * NOTE (demo): like the progress and pricing routes, this does not
 * yet check that the caller is the instructor from a real Auth.js
 * session — see the production hardening list in the README.
 * In production, only the signed-in instructor may change it.
 */
export async function GET() {
  const instructorStatus = await getInstructorStatus();
  return NextResponse.json({ instructorStatus });
}

export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));
  const instructorStatus = (body as { instructorStatus?: unknown }).instructorStatus;
  if (instructorStatus !== "free" && instructorStatus !== "trainee" && instructorStatus !== "adi") {
    return NextResponse.json(
      { error: "instructorStatus must be \"free\", \"trainee\" or \"adi\"." },
      { status: 400 },
    );
  }
  const saved = await setInstructorStatus(instructorStatus as InstructorStatus);
  return NextResponse.json({ instructorStatus: saved });
}
