import { NextResponse } from "next/server";
import { createHash } from "node:crypto";
import { ensureSchema, sql } from "../../../../lib/db";
import { updateUser } from "../../../../lib/data";
import { hashPassword } from "../../../../lib/passwords";

/**
 * POST /api/auth/reset-password { token, password }
 * The token comes from the emailed link; only its hash is stored.
 * Single use, one-hour expiry; using it invalidates any other
 * outstanding reset links for that account.
 */
export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));
  const token = String(body.token || "");
  const password = String(body.password || "");
  if (!token) return NextResponse.json({ error: "This reset link is not valid." }, { status: 400 });
  if (password.length < 8) {
    return NextResponse.json({ error: "Password must be at least 8 characters." }, { status: 400 });
  }
  await ensureSchema();
  const tokenHash = createHash("sha256").update(token).digest("hex");
  const { rows } = await sql`
    SELECT user_id FROM password_resets
    WHERE token_hash = ${tokenHash} AND used_at IS NULL AND expires_at > now()`;
  if (!rows[0]) {
    return NextResponse.json(
      { error: "This reset link has expired or already been used. Please request a new one." },
      { status: 400 },
    );
  }
  const userId = String(rows[0].user_id);
  await updateUser(userId, { passwordHash: await hashPassword(password) });
  await sql`UPDATE password_resets SET used_at = now() WHERE user_id = ${userId} AND used_at IS NULL`;
  return NextResponse.json({ ok: true });
}
