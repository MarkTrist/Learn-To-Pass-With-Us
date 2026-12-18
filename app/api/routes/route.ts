import { NextResponse } from "next/server";
import { ensureSchema, sql } from "../../../lib/db";
import { getUserById } from "../../../lib/data";

/**
 * Practice routes — Mark's RouteReady loops, built into the site
 * (Dec 2026). Practice loops around the Chichester test area,
 * never official DVSA test routes.
 *
 * GET    /api/routes                — list routes, in sort order.
 *        /api/routes?pupilId=...    — also that pupil's junctions.
 * POST   /api/routes                — instructor adds a route.
 * PATCH  /api/routes                — instructor amends a route.
 * DELETE /api/routes                — instructor deletes a route.
 * Body for writes: { instructorId, id? (PATCH/DELETE), name,
 * difficulty, area?, durationLabel?, distanceLabel?, skills?,
 * notes?, startPoint? }
 *
 * NOTE (demo auth): like /api/progress, writes trust the
 * instructorId from the body after checking that user really is
 * an instructor in the database. In production, take the id from
 * the Auth.js session instead.
 */

const DIFFICULTIES = ["Easy", "Moderate", "Challenging"];

type RouteRow = {
  id: string;
  name: string;
  difficulty: string;
  area: string | null;
  duration_label: string | null;
  distance_label: string | null;
  skills: string | null;
  notes: string | null;
  start_point: string | null;
  sort_order: number;
};

function rowToRoute(r: RouteRow) {
  return {
    id: r.id,
    name: r.name,
    difficulty: r.difficulty,
    area: r.area || "",
    durationLabel: r.duration_label || "",
    distanceLabel: r.distance_label || "",
    skills: r.skills || "",
    notes: r.notes || "",
    startPoint: r.start_point || "",
    sortOrder: r.sort_order,
  };
}

async function requireInstructor(instructorId?: string) {
  const instructor = await getUserById(instructorId || "instructor-1");
  return instructor && instructor.role === "instructor" ? instructor : null;
}

function clean(value: unknown, max = 500): string {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

export async function GET(req: Request) {
  try {
    await ensureSchema();
    const { rows } = await sql`
      SELECT * FROM practice_routes ORDER BY sort_order ASC, created_at ASC`;
    const pupilId = new URL(req.url).searchParams.get("pupilId");
    let junctions: unknown[] = [];
    if (pupilId) {
      const { rows: jRows } = await sql`
        SELECT id, name, notes, status, lat, lng, junction_type, created_at FROM pupil_junctions
        WHERE pupil_id = ${pupilId} ORDER BY created_at DESC`;
      junctions = jRows.map((j) => ({
        id: j.id,
        name: j.name,
        notes: j.notes || "",
        status: j.status,
        lat: j.lat === null || j.lat === undefined ? null : Number(j.lat),
        lng: j.lng === null || j.lng === undefined ? null : Number(j.lng),
        junctionType: j.junction_type || "",
        createdAt: j.created_at,
      }));
    }
    return NextResponse.json({
      routes: (rows as RouteRow[]).map(rowToRoute),
      junctions,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Routes could not be loaded." },
      { status: 503 },
    );
  }
}

export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));
  const { instructorId, name, difficulty } = body as Record<string, unknown>;
  if (!(await requireInstructor(clean(instructorId, 100) || undefined))) {
    return NextResponse.json({ error: "Only an instructor can add routes." }, { status: 403 });
  }
  if (!clean(name, 120)) {
    return NextResponse.json({ error: "Give the route a name." }, { status: 400 });
  }
  if (!DIFFICULTIES.includes(clean(difficulty, 20))) {
    return NextResponse.json(
      { error: "Difficulty must be Easy, Moderate or Challenging." },
      { status: 400 },
    );
  }
  await ensureSchema();
  const id = `route-${Date.now()}`;
  const { rows: maxRows } = await sql`
    SELECT COALESCE(MAX(sort_order), 0) AS max FROM practice_routes`;
  const sortOrder = Number(maxRows[0]?.max || 0) + 1;
  const { rows } = await sql`
    INSERT INTO practice_routes
      (id, name, difficulty, area, duration_label, distance_label, skills, notes, start_point, sort_order)
    VALUES (${id}, ${clean(name, 120)}, ${clean(difficulty, 20)},
      ${clean(body.area, 120) || null}, ${clean(body.durationLabel, 60) || null},
      ${clean(body.distanceLabel, 60) || null}, ${clean(body.skills, 200) || null},
      ${clean(body.notes, 2000) || null}, ${clean(body.startPoint, 200) || null},
      ${sortOrder})
    RETURNING *`;
  return NextResponse.json({ route: rowToRoute(rows[0] as RouteRow) });
}

export async function PATCH(req: Request) {
  const body = await req.json().catch(() => ({}));
  const { instructorId, id, name, difficulty } = body as Record<string, unknown>;
  if (!(await requireInstructor(clean(instructorId, 100) || undefined))) {
    return NextResponse.json({ error: "Only an instructor can amend routes." }, { status: 403 });
  }
  if (!clean(id, 100)) {
    return NextResponse.json({ error: "Route id is required." }, { status: 400 });
  }
  if (!clean(name, 120)) {
    return NextResponse.json({ error: "Give the route a name." }, { status: 400 });
  }
  if (!DIFFICULTIES.includes(clean(difficulty, 20))) {
    return NextResponse.json(
      { error: "Difficulty must be Easy, Moderate or Challenging." },
      { status: 400 },
    );
  }
  await ensureSchema();
  const { rows } = await sql`
    UPDATE practice_routes SET
      name = ${clean(name, 120)},
      difficulty = ${clean(difficulty, 20)},
      area = ${clean(body.area, 120) || null},
      duration_label = ${clean(body.durationLabel, 60) || null},
      distance_label = ${clean(body.distanceLabel, 60) || null},
      skills = ${clean(body.skills, 200) || null},
      notes = ${clean(body.notes, 2000) || null},
      start_point = ${clean(body.startPoint, 200) || null}
    WHERE id = ${clean(id, 100)}
    RETURNING *`;
  if (!rows[0]) return NextResponse.json({ error: "Route not found." }, { status: 404 });
  return NextResponse.json({ route: rowToRoute(rows[0] as RouteRow) });
}

export async function DELETE(req: Request) {
  const body = await req.json().catch(() => ({}));
  const { instructorId, id } = body as Record<string, unknown>;
  if (!(await requireInstructor(clean(instructorId, 100) || undefined))) {
    return NextResponse.json({ error: "Only an instructor can delete routes." }, { status: 403 });
  }
  if (!clean(id, 100)) {
    return NextResponse.json({ error: "Route id is required." }, { status: 400 });
  }
  await ensureSchema();
  const { rows } = await sql`
    DELETE FROM practice_routes WHERE id = ${clean(id, 100)} RETURNING id`;
  if (!rows[0]) return NextResponse.json({ error: "Route not found." }, { status: 404 });
  return NextResponse.json({ ok: true });
}
