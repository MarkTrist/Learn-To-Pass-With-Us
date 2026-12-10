import { NextResponse } from "next/server";
import { deleteUser, getUserById } from "../../../lib/data";

/**
 * DELETE /api/account — delete a pupil's own account.
 * Body: { userId } — the id comes from the signed-in user's session
 * (the settings page sends it). The instructor account cannot be
 * deleted this way. Deleting removes the user and all of their
 * lessons, messages, progress, prices and time requests (see
 * deleteUser in lib/data.ts), and cancelling their future lessons
 * also removes their booked-lessons calendar events through the
 * normal cancel path — callers should cancel lessons first.
 *
 * NOTE (demo auth): this route trusts the userId from the body, the
 * same way other demo routes do. In production, take the user id
 * from the Auth.js session and never from the request body.
 */
export async function DELETE(req: Request) {
  const { userId } = (await req.json().catch(() => ({}))) as { userId?: string };
  if (!userId) return NextResponse.json({ error: "userId is required." }, { status: 400 });
  const user = await getUserById(userId);
  if (!user) return NextResponse.json({ error: "Account not found." }, { status: 404 });
  if (user.role === "instructor") {
    return NextResponse.json({ error: "The instructor account cannot be deleted from here." }, { status: 403 });
  }
  await deleteUser(userId);
  return NextResponse.json({ deleted: true });
}
