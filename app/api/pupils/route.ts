import { NextResponse } from "next/server";
import {
  getBlockPaidGbp,
  getHoursBalanceMinutes,
  getLessons,
  getUsers,
  updateUser,
} from "../../../lib/data";
import { pupilStats } from "../../../lib/pupil-stats";

/**
 * GET /api/pupils — every pupil with their lesson stats.
 * Returns { pupils: [{ id, name, email, homeAddress, createdAt,
 * archivedAt, stats, lessonCount }] } where stats is
 * pupilStats() (hours booked / done, cost coming up, total paid)
 * and lessonCount is the pupil's non-cancelled lessons.
 * By default archived pupils are excluded; ?archived=1 lists
 * archived pupils only.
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
