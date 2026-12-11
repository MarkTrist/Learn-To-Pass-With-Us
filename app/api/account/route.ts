import { NextResponse } from "next/server";
import { deleteUser, getLessons, getUserById } from "../../../lib/data";
import { deleteBookedLessonEvent } from "../../../lib/google-calendar";

/**
 * DELETE /api/account — delete a pupil's own account.
 * Body: { userId } — the id comes from the signed-in user's session
 * (the settings page sends it). The instructor account cannot be
 * deleted this way. Deleting removes the user and all of their
 * lessons, messages, progress, prices and time requests (see
 * deleteUser in lib/data.ts). All of their lessons' Google
 * Calendar events are removed first — booked and completed —
 * through the same delete the cancel path uses. Otherwise deleting
 * a pupil would leave orphan events (and alarms) behind for a
 * pupil who no longer exists. Note the difference from marking a
 * lesson done, which keeps its event while the pupil exists; only
 * deleting the pupil clears completed lessons' events too.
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
  // Remove the calendar events for all of their lessons first
  // (best-effort — a calendar failure must not block the
  // deletion itself). Booked lessons' events go because the
  // lessons no longer exist; completed lessons' events go too,
  // because the pupil they belong to is gone — keeping one would
  // leave an event (and an alarm) for a pupil who no longer
  // exists. Cancelled lessons have no event to remove.
  const lessons = await getLessons();
  for (const lesson of lessons) {
    if (lesson.pupilId !== userId || lesson.status === "cancelled") continue;
    if (!lesson.googleEventId) continue;
    try {
      await deleteBookedLessonEvent(lesson.googleEventId);
    } catch (err) {
      console.warn(`[account] Could not delete calendar event for lesson ${lesson.id}:`, err);
    }
  }
  await deleteUser(userId);
  return NextResponse.json({ deleted: true });
}
