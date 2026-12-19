import { NextResponse } from "next/server";
import { getUserById } from "../../../../lib/data";
import { sendPushToUser } from "../../../../lib/push";

/**
 * POST /api/push/test { userId }
 * Sends a test notification to the signed-in user's devices and
 * reports what actually happened (subscriptions found, sent,
 * failed, push-service status codes) so a missing notification
 * can be diagnosed instead of guessed at. No endpoints/keys leak.
 */
export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));
  const { userId } = body as { userId?: string };
  if (!userId) return NextResponse.json({ error: "Missing user." }, { status: 400 });
  const user = await getUserById(userId).catch(() => undefined);
  if (!user) return NextResponse.json({ error: "Unknown user." }, { status: 404 });
  const result = await sendPushToUser(userId, {
    title: "Test notification",
    body: "Notifications are working — you'll get a ping for bookings, changes and new pupils.",
    url: "/schedule",
  });
  return NextResponse.json(result);
}
