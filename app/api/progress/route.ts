import { NextResponse } from "next/server";
import { getProgress, getUserById, setProgressLevel } from "../../../lib/data";
import { PROGRESS_SECTIONS, levelLabel, sectionPercentage } from "../../../lib/progress";

/**
 * GET /api/progress?pupilId=pupil-1 — the pupil's progress, grouped
 * into the five sections from Mark's screenshots (Basic Skills,
 * Junctions, Manoeuvres, Road Use, Other), with each topic's level
 * (0–4) and each section's computed percentage.
 *
 * PATCH /api/progress — an instructor sets one topic's level for a
 * pupil. Body: { pupilId, topicKey, level, note?, instructorId? }
 * level must be 0–4. The instructorId is checked against the
 * database (the caller must be a user with role "instructor").
 *
 * NOTE (demo auth): this route trusts the instructorId from the
 * body, the same way /api/pupil trusts checkedBy today — the demo
 * has no server session to check against. In production, take the
 * instructor id from the Auth.js session and reject the request
 * if the caller is not an instructor for that pupil; never trust
 * a role or id from the request body.
 */
export async function GET(req: Request) {
  try {
    const pupilId = new URL(req.url).searchParams.get("pupilId");
    if (!pupilId) return NextResponse.json({ error: "pupilId is required." }, { status: 400 });
    const pupil = await getUserById(pupilId);
    if (!pupil) return NextResponse.json({ error: "Pupil not found." }, { status: 404 });
    const rows = await getProgress(pupilId);
    const byKey = new Map(rows.map((r) => [r.topicKey, r]));
    const sections = PROGRESS_SECTIONS.map((section) => {
      const topics = section.topics.map((topic) => {
        const row = byKey.get(topic.key);
        const level = row?.level ?? 0;
        return {
          key: topic.key,
          name: topic.name,
          level,
          label: levelLabel(level),
          note: row?.note,
          updatedAt: row?.updatedAt,
        };
      });
      return {
        key: section.key,
        name: section.name,
        percentage: sectionPercentage(topics.map((t) => t.level)),
        topics,
      };
    });
    return NextResponse.json({ pupil: { id: pupil.id, name: pupil.name }, sections });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Progress could not be loaded." },
      { status: 503 },
    );
  }
}

export async function PATCH(req: Request) {
  const body = await req.json().catch(() => ({}));
  const { pupilId, topicKey, level, note, instructorId } = body as {
    pupilId?: string;
    topicKey?: string;
    level?: number;
    note?: string;
    instructorId?: string;
  };
  if (!pupilId || !topicKey) {
    return NextResponse.json({ error: "pupilId and topicKey are required." }, { status: 400 });
  }
  if (typeof level !== "number" || !Number.isInteger(level) || level < 0 || level > 4) {
    return NextResponse.json({ error: "Level must be a whole number from 0 to 4." }, { status: 400 });
  }
  const known = PROGRESS_SECTIONS.some((s) => s.topics.some((t) => t.key === topicKey));
  if (!known) {
    return NextResponse.json({ error: "Unknown progress topic." }, { status: 400 });
  }
  const instructor = await getUserById(instructorId || "instructor-1");
  if (!instructor || instructor.role !== "instructor") {
    return NextResponse.json({ error: "Only an instructor can update progress." }, { status: 403 });
  }
  const pupil = await getUserById(pupilId);
  if (!pupil || pupil.role !== "pupil") {
    return NextResponse.json({ error: "Pupil not found." }, { status: 404 });
  }
  const updated = await setProgressLevel(pupilId, topicKey, level, note);
  return NextResponse.json({
    topic: {
      key: updated.topicKey,
      name: updated.topic,
      level: updated.level,
      label: levelLabel(updated.level),
      note: updated.note,
      updatedAt: updated.updatedAt,
    },
  });
}
