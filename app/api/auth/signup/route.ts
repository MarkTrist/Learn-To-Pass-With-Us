import { NextResponse } from "next/server";
import { addUser, findUserByEmail, sendWelcomeMessage } from "../../../../lib/data";
import { hashPassword, verifyPassword } from "../../../../lib/passwords";
import type { User } from "../../../../lib/types";
import { sendNewPupilEmail } from "../../../../lib/email";
import { sendNewPupilPush } from "../../../../lib/push";

/**
 * POST /api/auth/signup
 * Body: { name, email, role: "pupil" | "instructor", passcode?, loginOnly?, password?, homeAddress?, savedAddresses? }
 *
 * Email accounts now have passwords (scrypt hash in password_hash —
 * see lib/passwords.ts). Sign-up requires a password of at least 8
 * characters; log-in verifies it. Without the password check, anyone
 * who knew a pupil's email address could log in as them.
 *
 * Google sign-in never sets a password: an account created with
 * Google must keep signing in with Google, and email log-in for it
 * is refused with a message saying so.
 *
 * Instructor sign-up is gated by INSTRUCTOR_PASSCODE, read ONLY from
 * the environment. The actual code is never in this repo, in docs, or
 * in any .env file committed here. Set it in Vercel env vars.
 * Comparison is done server-side; a wrong code returns a generic error
 * and does not reveal whether the code is configured.
 */
export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));
  const { name, email, role, passcode, loginOnly, password, homeAddress, savedAddresses } = body as {
    name?: string; email?: string; role?: "pupil" | "instructor"; passcode?: string; loginOnly?: boolean;
    password?: string; homeAddress?: string; savedAddresses?: { label: string; address: string }[];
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
    if (!existing.passwordHash) {
      return NextResponse.json({
        error: existing.invitePending
          ? "Your account was set up by your instructor — please use the set-password link in your invite email first (ask Mark to resend it if it has expired)."
          : "This account was created with Google — please sign in with Google.",
      }, { status: 403 });
    }
    if (!password || !(await verifyPassword(password, existing.passwordHash))) {
      return NextResponse.json({ error: "Incorrect password." }, { status: 403 });
    }
    return NextResponse.json({ user: existing });
  }

  if (!password || password.length < 8) {
    return NextResponse.json({ error: "Please choose a password of at least 8 characters." }, { status: 400 });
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

  // An account with this email already exists: only its password
  // gets you in — otherwise anyone could take over an account by
  // "signing up" again with the same email.
  if (existing) {
    if (!existing.passwordHash) {
      return NextResponse.json({
        error: existing.invitePending
          ? "Your account was already set up by your instructor — please use the set-password link in your invite email, then log in."
          : "An account with this email already exists — it was created with Google, so please sign in with Google.",
      }, { status: 409 });
    }
    if (!(await verifyPassword(password, existing.passwordHash))) {
      return NextResponse.json({ error: "An account with this email already exists. Please log in with your password." }, { status: 409 });
    }
    return NextResponse.json({ user: existing });
  }

  const user: User = {
    id: `user-${Date.now()}`,
    name: name || "New user",
    email,
    passwordHash: await hashPassword(password),
    role: role === "instructor" ? "instructor" : "pupil",
    termsAcceptedAt: null,
    homeAddress: (homeAddress || "").trim() || undefined,
    savedAddresses: [
      ...(homeAddress ? [{ label: "Home", address: homeAddress.trim() }] : []),
      ...((savedAddresses || []).filter((a) => a.address && a.address.trim())),
    ],
    createdAt: new Date().toISOString(),
  };
  await addUser(user);
  if (user.role === "pupil") {
    // Tell Mark — best-effort, never blocks signup.
    await sendWelcomeMessage(user).catch(() => undefined);
    await sendNewPupilEmail(user).catch(() => undefined);
    await sendNewPupilPush(user.name).catch(() => undefined);
  }
  return NextResponse.json({ user }, { status: 201 });
}
