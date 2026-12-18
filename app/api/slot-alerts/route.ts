import { NextResponse } from "next/server";
import { getUserById, updateUser } from "../../../lib/data";

/**
 * Slot-alert opt-in (Dec 2026): pupils who turn this on are first
 * to hear (push only) when a cancellation or removed block frees
 * a slot — see lib/slot-alerts.ts.
 * GET   ?userId=                 -> { slotAlerts }
 * PATCH { userId, slotAlerts }   -> { slotAlerts }
 * Follows the site's existing demo-auth pattern (userId from the
 * client session, checked against the database, pupils only).
 */

export async function GET(req: Request) {
  const userId = new URL(req.url).searchParams.get("userId") || "";
  const user = userId ? await getUserById(userId).catch(() => undefined) : undefined;
  if (!user || user.role !== "pupil") {
    return NextResponse.json({ error: "Pupil not found." }, { status: 404 });
  }
  return NextResponse.json({ slotAlerts: Boolean(user.slotAlerts) });
}

export async function PATCH(req: Request) {
  const body = await req.json().catch(() => ({}));
  const { userId, slotAlerts } = body as { userId?: string; slotAlerts?: unknown };
  if (!userId || typeof slotAlerts !== "boolean") {
    return NextResponse.json({ error: "Missing details." }, { status: 400 });
  }
  const user = await getUserById(userId).catch(() => undefined);
  if (!user || user.role !== "pupil") {
    return NextResponse.json({ error: "Pupil not found." }, { status: 404 });
  }
  const updated = await updateUser(userId, { slotAlerts });
  if (!updated) return NextResponse.json({ error: "Pupil not found." }, { status: 404 });
  return NextResponse.json({ slotAlerts: Boolean(updated.slotAlerts) });
}
