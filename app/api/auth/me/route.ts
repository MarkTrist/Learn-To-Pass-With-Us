import { NextResponse } from "next/server";
import { auth } from "../../../../lib/auth";
import { findUserByEmail } from "../../../../lib/data";

/**
 * GET /api/auth/me — the Postgres user record for whoever is signed
 * in with Google (Auth.js server session). Used by
 * components/SessionSync.tsx to copy the Google sign-in into the
 * client session every page reads (localStorage), so a Google
 * sign-in replaces any stale record left behind.
 *
 * The Auth.js session's own user id is the Google account id, not
 * the Postgres user id — so this route maps by email, which is the
 * stable link between the two, and returns the Postgres id and role
 * the rest of the site works with. Only the id, name, email and
 * role are returned — never passwordHash.
 *
 * Returns 401 when nobody is signed in with Google (email log-in
 * users have no Auth.js session — that is normal, and the caller
 * leaves the client session alone).
 */
export async function GET() {
  const session = await auth();
  if (!session?.user?.email) {
    return NextResponse.json({ user: null }, { status: 401 });
  }
  const user = await findUserByEmail(session.user.email);
  if (!user) {
    return NextResponse.json({ user: null }, { status: 404 });
  }
  return NextResponse.json({
    user: { id: user.id, name: user.name, email: user.email, role: user.role, termsAcceptedAt: user.termsAcceptedAt ?? null },
  });
}
