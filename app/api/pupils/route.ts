import { NextResponse } from "next/server";
import {
  addUser,
  findUserByEmail,
  getBlockPaidGbp,
  getHoursBalanceMinutes,
  getLessons,
  getUserById,
  getUsers,
  sendWelcomeMessage,
  updateUser,
} from "../../../lib/data";
import { pupilStats } from "../../../lib/pupil-stats";
import { createAndSendInvite } from "../../../lib/pupil-invite";
import type { User } from "../../../lib/types";

/**
 * GET /api/pupils — every pupil with their lesson stats.
 * Returns { pupils: [{ id, name, email, homeAddress, createdAt,
 * archivedAt, stats, lessonCount }] } where stats is
 * pupilStats() (hours booked / done, cost coming up, total paid)
 * and lessonCount is the pupil's non-cancelled lessons.
 * By default archived pupils are excluded; ?archived=1 lists
 * archived pupils only.
 *
 * POST /api/pupils — instructor adds a pupil by hand.
 * Body: { instructorId, name, email, homeAddress, mobile? }.
 * Creates the pupil account (no password yet, Terms not yet
 * accepted), sends the automatic welcome message and an email
 * invite with a one-time set-password link (7 days, single use —
 * see lib/pupil-invite.ts), and returns the link plus a
 * copy-paste text so Mark can WhatsApp/text it himself. The
 * pupil can be booked for straight away. A duplicate email is
 * refused with 409 and nothing is changed.
 *
 * PATCH /api/pupils — archive or unarchive a pupil.
 * Body: { pupilId, archived: boolean }. Sets archivedAt to now
 * (archive) or null (unarchive).
 *
 * NOTE (demo auth): this route trusts the caller, the same way
 * other demo routes do — the pupils page only shows these
 * controls to the instructor, but nothing here verifies that.
 * In production, take the caller from the Auth.js session and
 * reject the request if they are not the instructor; never trust
 * a role from the request body.
 */
export async function GET(req: Request) {
  const archivedOnly = new URL(req.url).searchParams.get("archived") === "1";
  const users = await getUsers();
  const lessons = await getLessons();
  const pupils = users.filter(
    (u) => u.role === "pupil" && (archivedOnly ? Boolean(u.archivedAt) : !u.archivedAt),
  );
  return NextResponse.json({
    pupils: await Promise.all(
      pupils.map(async (u) => {
        const pupilLessons = lessons.filter((l) => l.pupilId === u.id);
        const [blockPaidGbp, hoursBalanceMinutes] = await Promise.all([
          getBlockPaidGbp(u.id),
          getHoursBalanceMinutes(u.id),
        ]);
        return {
          id: u.id,
          name: u.name,
          email: u.email,
          homeAddress: u.homeAddress ?? null,
          invitePending: Boolean(u.invitePending),
          createdAt: u.createdAt,
          archivedAt: u.archivedAt ?? null,
          stats: pupilStats(pupilLessons, { blockPaidGbp, hoursBalanceMinutes }),
          lessonCount: pupilLessons.filter((l) => l.status !== "cancelled").length,
        };
      }),
    ),
  });
}

export async function PATCH(req: Request) {
  const body = await req.json().catch(() => ({}));
  const { pupilId, archived } = body as { pupilId?: string; archived?: boolean };
  if (!pupilId || typeof archived !== "boolean") {
    return NextResponse.json(
      { error: "pupilId and archived (true/false) are required." },
      { status: 400 },
    );
  }
  const users = await getUsers();
  const pupil = users.find((u) => u.id === pupilId && u.role === "pupil");
  if (!pupil) {
    return NextResponse.json({ error: "Pupil not found." }, { status: 404 });
  }
  const updated = await updateUser(pupilId, {
    archivedAt: archived ? new Date().toISOString() : null,
  });
  if (!updated) {
    return NextResponse.json({ error: "Pupil not found." }, { status: 404 });
  }
  return NextResponse.json({
    pupil: {
      id: updated.id,
      name: updated.name,
      email: updated.email,
      archivedAt: updated.archivedAt ?? null,
    },
  });
}

export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));
  const { instructorId, name, email, homeAddress, mobile } = body as {
    instructorId?: string; name?: string; email?: string;
    homeAddress?: string; mobile?: string;
  };
  // Same demo-auth pattern as /api/open-days: the caller must
  // name a user who really is the instructor. (Real session
  // authorisation is the known later hardening.)
  const instructor = instructorId ? await getUserById(String(instructorId)) : undefined;
  if (!instructor || instructor.role !== "instructor") {
    return NextResponse.json({ error: "Only the instructor can add pupils." }, { status: 403 });
  }
  // Every field is optional (Mark, Jan 2027): he may only know a
  // first name. No email = invite link is copy-paste only; no
  // home address = pupil/instructor fills it in later (booking
  // slots need pickup/drop-off addresses entered at booking).
  const cleanName = (name || "").trim() || "New pupil";
  const cleanEmail = (email || "").trim().toLowerCase();
  const cleanAddress = (homeAddress || "").trim();
  const cleanMobile = (mobile || "").trim();
  if (cleanEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    return NextResponse.json({ error: "That email address does not look right — check it or leave it blank." }, { status: 400 });
  }
  if (cleanMobile && !/^[+0-9][0-9\s()-]{6,19}$/.test(cleanMobile)) {
    return NextResponse.json({ error: "That mobile number does not look right — check it or leave it blank." }, { status: 400 });
  }

  const existing = cleanEmail ? await findUserByEmail(cleanEmail) : undefined;
  if (existing) {
    return NextResponse.json(
      {
        error: existing.role === "instructor"
          ? "That email belongs to the instructor account."
          : existing.invitePending
            ? `${existing.name} is already added with that email and has not set a password yet — use Resend invite on their profile instead.`
            : `An account with that email already exists (${existing.name}). They can log in as normal — no need to add them again.`,
        existingPupilId: existing.role === "pupil" ? existing.id : undefined,
        invitePending: Boolean(existing.invitePending),
      },
      { status: 409 },
    );
  }

  const user: User = {
    id: `user-${Date.now()}`,
    name: cleanName,
    email: cleanEmail,
    passwordHash: null,
    role: "pupil",
    termsAcceptedAt: null,
    homeAddress: cleanAddress || undefined,
    mobile: cleanMobile || undefined,
    invitePending: true,
    savedAddresses: cleanAddress ? [{ label: "Home", address: cleanAddress }] : [],
    createdAt: new Date().toISOString(),
  };
  const created = await addUser(user);
  if (cleanEmail && created.id !== user.id) {
    // Lost a race with a simultaneous sign-up for the same email.
    return NextResponse.json(
      { error: "An account with that email already exists. They can log in as normal." },
      { status: 409 },
    );
  }
  await sendWelcomeMessage(created).catch(() => undefined);
  const invite = await createAndSendInvite(created);
  return NextResponse.json(
    {
      pupil: {
        id: created.id, name: created.name, email: created.email,
        homeAddress: created.homeAddress ?? null, mobile: created.mobile ?? null,
        invitePending: true, createdAt: created.createdAt,
      },
      inviteLink: invite.inviteLink,
      copyText: invite.copyText,
      emailSent: invite.emailSent,
      emailSkipped: !cleanEmail,
    },
    { status: 201 },
  );
}
