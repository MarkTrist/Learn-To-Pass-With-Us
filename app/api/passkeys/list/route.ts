import { NextResponse } from "next/server";
import { sql, ensureSchema } from "../../../../lib/db";
import { userPasskeys } from "../../../../lib/passkeys";
export async function GET(req: Request) {
  const userId = new URL(req.url).searchParams.get("userId") || "";
  const rows = userId ? await userPasskeys(userId) : [];
  return NextResponse.json({ passkeys: rows.map((p: any) => ({ id: p.id, deviceName: p.device_name, createdAt: p.created_at })) });
}
export async function DELETE(req: Request) {
  const { userId, id } = await req.json().catch(() => ({}));
  await ensureSchema();
  await sql`DELETE FROM passkeys WHERE id=${id} AND user_id=${userId}`;
  return NextResponse.json({ ok: true });
}
