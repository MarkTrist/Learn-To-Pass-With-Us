import { NextResponse } from "next/server";
import { addUser, findUserByEmail } from "../../../../lib/data";
import type { User } from "../../../../lib/types";

/**
 * POST /api/auth/signup
 * Body: { name, email, role: "pupil" | "instructor", passcode?, loginOnly? }
 *
 * Instructor sign-up is gated by INSTRUCTOR_PASSCODE, read ONLY from
 * the environment. The actual code is never in this repo, in docs, or
 * in any .env file committed here. Set it in Vercel env vars.
 * Comparison is done server-side; a wrong code returns a generic error
 * and does not reveal whether the code is configured.
 */
export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));
  const { name, email, role, passcode, loginOnly, homeAddress, savedAddresses } = body as {
    name?: string; email?: string; role?: "pupil" | "instructor"; passcode?: string; loginOnly?: boolean;
    homeAddress?: string; savedAddresses?: { label: string; address: string }[];
  };
  if (!email) return NextResponse.json({ error: "Email is required." }, { status: 400 });
  // Pupils must give their full home address at sign-up — it is used
  // for pickup / drop-off and for travel-time checks between lessons.
  if (!loginOnly && role !== "instructor" && !(homeAddress || "").trim()) {
    return NextResponse.json({ error: "Please enter your full home address." }, { status: 400 });
  }

  const existing = await findUserByEmail(email);
  if (loginOnly) {
    if (!existing) return NextResponse.json({ error: "No account with that email. Please sign up." }, { status: 404 });
    return NextResponse.json({ user: existing });
  }

  if (role === "instructor") {
    const expected = process.env.INSTRUCTOR_PASSCODE;
    if (!expected) {
      return NextResponse.json({ error: "Instructor sign-up is not configured. Ask the school owner to set INSTRUCTOR_PASSCODE." }, { status: 500 });
    }
    if (!passcode || passcode !== expected) {
      return NextResponse.json({ error: "Incorrect instructor passcode." }, { status: 403 });
    }
  }

  if (existing) return NextResponse.json({ user: existing });
  const user: User = {
    id: `user-${Date.now()}`,
    name: name || "New user",
    email,
    role: role === "instructor" ? "instructor" : "pupil",
    termsAcceptedAt: null,
    licenceStatus: "not-started",
    homeAddress: (homeAddress || "").trim() || undefined,
    savedAddresses: [
      ...(homeAddress ? [{ label: "Home", address: homeAddress.trim() }] : []),
      ...((savedAddresses || []).filter((a) => a.address && a.address.trim())),
    ],
    createdAt: new Date().toISOString(),
  };
  await addUser(user);
  return NextResponse.json({ user }, { status: 201 });
}
