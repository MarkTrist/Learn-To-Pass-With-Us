import { NextResponse } from "next/server";
import { getUserById, updateUser } from "../../../../lib/data";

/**
 * POST /api/terms/accept — record a pupil's Terms agreement on
 * their account (users.terms_accepted_at), so the Terms splash
 * shows once ever, on any device, instead of once per browser.
 * Only the first agreement is kept; repeat calls return the
 * original timestamp.
 */
export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));
  const userId = String(body.userId || "");
  if (!userId) return NextResponse.json({ error: "Missing user." }, { status: 400 });
  const user = await getUserById(userId);
  if (!user) return NextResponse.json({ error: "User not found." }, { status: 404 });
  if (user.termsAcceptedAt) {
    return NextResponse.json({ termsAcceptedAt: user.termsAcceptedAt });
  }
  const termsAcceptedAt = new Date().toISOString();
  await updateUser(userId, { termsAcceptedAt });
  return NextResponse.json({ termsAcceptedAt });
}
