import { NextResponse } from "next/server";
import { ensureSchema, sql } from "../../../lib/db";
import { getUserById } from "../../../lib/data";

/**
 * A pupil's own tricky junctions (Dec 2026, from RouteReady's
 * "My junctions"). Pupils save junctions they want to practise
 * and mark them mastered when they have them sorted.
 *
 * POST   /api/junctions — { pupilId, name, notes? }
 * PATCH  /api/junctions — { pupilId, id, name?, notes?, status? }
 *        status is 'to_practise' or 'mastered'.
 * DELETE /api/junctions — { pupilId, id }
 * Listing is via GET /api/routes?pupilId=... so the Routes page
 * loads everything in one request. Every write is scoped to the
 * pupil's own rows.
 */

const STATUSES = ["to_practise", "mastered"];

function clean(value: unknown, max = 500): string {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

async function requirePupil(pupilId: string) {
  if (!pupilId) return null;
  const pupil = await getUserById(pupilId);
  return pupil && pupil.role === "pupil" ? pupil : null;
}

function rowToJunction(j: Record<string, unknown>) {
  return {
    id: j.id,
    name: j.name,
    notes: (j.notes as string) || "",
    status: j.status,
    createdAt: j.created_at,
  };
}

export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));
  const pupilId = clean(body.pupilId, 100);
  if (!(await requirePupil(pupilId))) {
    return NextResponse.json({ error: "Log in as a pupil to save junctions." }, { status: 403 });
  }
  if (!clean(body.name, 160)) {
    return NextResponse.json({ error: "Name the junction, e.g. the roads that meet there." }, { status: 400 });
  }
  await ensureSchema();
  const id = `junction-${Date.now()}`;
  const { rows } = await sql`
    INSERT INTO pupil_junctions (id, pupil_id, name, notes, status)
    VALUES (${id}, ${pupilId}, ${clean(body.name, 160)},
      ${clean(body.notes, 1000) || null}, 'to_practise')
    RETURNING *`;
  return NextResponse.json({ junction: rowToJunction(rows[0]) });
}

export async function PATCH(req: Request) {
  const body = await req.json().catch(() => ({}));
  const pupilId = clean(body.pupilId, 100);
  const id = clean(body.id, 100);
  if (!(await requirePupil(pupilId))) {
    return NextResponse.json({ error: "Log in as a pupil to update junctions." }, { status: 403 });
  }
  if (!id) return NextResponse.json({ error: "Junction id is required." }, { status: 400 });
  const status = clean(body.status, 20);
  if (status && !STATUSES.includes(status)) {
    return NextResponse.json(
      { error: "Status must be to_practise or mastered." },
      { status: 400 },
    );
  }
  if (body.name !== undefined && !clean(body.name, 160)) {
    return NextResponse.json({ error: "Name the junction, e.g. the roads that meet there." }, { status: 400 });
  }
  await ensureSchema();
  const { rows: existing } = await sql`
    SELECT * FROM pupil_junctions WHERE id = ${id} AND pupil_id = ${pupilId}`;
  if (!existing[0]) return NextResponse.json({ error: "Junction not found." }, { status: 404 });
  const current = existing[0];
  const { rows } = await sql`
    UPDATE pupil_junctions SET
      name = ${body.name !== undefined ? clean(body.name, 160) : current.name},
      notes = ${body.notes !== undefined ? clean(body.notes, 1000) || null : current.notes},
      status = ${status || current.status}
    WHERE id = ${id} AND pupil_id = ${pupilId}
    RETURNING *`;
  return NextResponse.json({ junction: rowToJunction(rows[0]) });
}

export async function DELETE(req: Request) {
  const body = await req.json().catch(() => ({}));
  const pupilId = clean(body.pupilId, 100);
  const id = clean(body.id, 100);
  if (!(await requirePupil(pupilId))) {
    return NextResponse.json({ error: "Log in as a pupil to delete junctions." }, { status: 403 });
  }
  if (!id) return NextResponse.json({ error: "Junction id is required." }, { status: 400 });
  await ensureSchema();
  const { rows } = await sql`
    DELETE FROM pupil_junctions
    WHERE id = ${id} AND pupil_id = ${pupilId}
    RETURNING id`;
  if (!rows[0]) return NextResponse.json({ error: "Junction not found." }, { status: 404 });
  return NextResponse.json({ ok: true });
}
