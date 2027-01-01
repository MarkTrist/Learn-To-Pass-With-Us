import { NextResponse } from "next/server";
import { getUserById } from "../../../../lib/data";
import { createAndSendInvite } from "../../../../lib/pupil-invite";

/**
 * POST /api/pupils/invite — resend the set-password invite.
 * Body: { instructorId, pupilId }.
 * Only for pupils Mark added by hand who have not set a password
 * yet (invitePending). Sends a fresh 7-day single-use link (any
 * earlier link stops working) and returns the copy-paste text.
 */
export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));
  const { instructorId, pupilId } = body as { instructorId?: string; pupilId?: string };
  const instructor = instructorId ? await getUserById(String(instructorId)) : undefined;
  if (!instructor || instructor.role !== "instructor") {
    return NextResponse.json({ error: "Only the instructor can resend invites." }, { status: 403 });
  }
  if (!pupilId) return NextResponse.json({ error: "pupilId is required." }, { status: 400 });
  const pupil = await getUserById(String(pupilId));
  if (!pupil || pupil.role !== "pupil") {
    return NextResponse.json({ error: "Pupil not found." }, { status: 404 });
  }
  if (!pupil.invitePending) {
    return NextResponse.json(
      { error: `${pupil.name} has already set a password (or signed up themselves), so no invite is needed. If they have forgotten it, they can use "Forgot password" on the log-in page.` },
      { status: 409 },
    );
  }
  const invite = await createAndSendInvite(pupil);
  return NextResponse.json({
    pupil: { id: pupil.id, name: pupil.name, email: pupil.email, invitePending: true },
    inviteLink: invite.inviteLink,
    copyText: invite.copyText,
    emailSent: invite.emailSent,
    emailSkipped: !pupil.email,
  });
}
