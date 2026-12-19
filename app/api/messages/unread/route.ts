import { NextResponse } from "next/server";
import { getUnreadMessageCounts, getUserById } from "../../../../lib/data";

/**
 * GET /api/messages/unread?userId=… — how many unread messages
 * this user has: { total, byPupil }. Powers the badge on the
 * Messages menu button (total) and the per-pupil counts in the
 * instructor's pupil picker (byPupil, keyed by pupil id).
 * Read-only: fetching counts never marks anything read — only
 * opening a thread does that (see ../route.ts).
 */
export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const userId = searchParams.get("userId") || "";
  const user = userId ? await getUserById(userId) : undefined;
  if (!user) {
    return NextResponse.json({ total: 0, byPupil: {} });
  }
  const unread = await getUnreadMessageCounts(user.id);
  return NextResponse.json(unread);
}
