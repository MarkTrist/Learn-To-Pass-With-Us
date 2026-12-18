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
const JUNCTION_TYPES = ["Roundabout", "Crossroads", "T-junction", "Traffic lights", "One-way system", "Other"];

function coord(value: unknown, min: number, max: number): number | null | undefined {
  if (value === undefined) return undefined;
  if (value === null || value === "") return null;
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) && n >= min && n <= max ? n : undefined;
}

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
    lat: j.lat === null || j.lat === undefined ? null : Number(j.lat),
    lng: j.lng === null || j.lng === undefined ? null : Number(j.lng),
    junctionType: (j.junction_type as string) || "",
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
  const junctionType = clean(body.junctionType, 40);
  if (junctionType && !JUNCTION_TYPES.includes(junctionType)) {
    return NextResponse.json({ error: "Choose a junction type from the list." }, { status: 400 });
  }
  const lat = coord(body.lat, -90, 90);
  const lng = coord(body.lng, -180, 180);
  if ((body.lat !== undefined && body.lat !== null && lat === undefined) ||
      (body.lng !== undefined && body.lng !== null && lng === undefined) ||
      (lat == null) !== (lng == null)) {
    return NextResponse.json({ error: "Pin position looks wrong — drop the pin again." }, { status: 400 });
  }
  await ensureSchema();
  const id = `junction-${Date.now()}`;
  const { rows } = await sql`
    INSERT INTO pupil_junctions (id, pupil_id, name, notes, status, lat, lng, junction_type)
    VALUES (${id}, ${pupilId}, ${clean(body.name, 160)},
      ${clean(body.notes, 1000) || null}, 'to_practise',
      ${lat ?? null}, ${lng ?? null}, ${junctionType || null})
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
  const junctionType = clean(body.junctionType, 40);
  if (body.junctionType !== undefined && junctionType && !JUNCTION_TYPES.includes(junctionType)) {
    return NextResponse.json({ error: "Choose a junction type from the list." }, { status: 400 });
  }
  const lat = coord(body.lat, -90, 90);
  const lng = coord(body.lng, -180, 180);
  if ((body.lat !== undefined && body.lat !== null && lat === undefined) ||
      (body.lng !== undefined && body.lng !== null && lng === undefined) ||
      (body.lat !== undefined && body.lng !== undefined && (lat == null) !== (lng == null))) {
    return NextResponse.json({ error: "Pin position looks wrong — drop the pin again." }, { status: 400 });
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
      status = ${status || current.status},
      lat = ${body.lat !== undefined ? lat ?? null : current.lat},
      lng = ${body.lng !== undefined ? lng ?? null : current.lng},
      junction_type = ${body.junctionType !== undefined ? junctionType || null : current.junction_type}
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
