import { NextResponse } from "next/server";
import { createHash, randomBytes } from "node:crypto";
import { ensureSchema, sql } from "../../../../lib/db";
import { findUserByEmail } from "../../../../lib/data";
import { sendPasswordResetEmail } from "../../../../lib/email";

/**
 * POST /api/auth/forgot-password { email }
 * Always answers the same way, whether or not the email has an
 * account, so it cannot be used to probe who has signed up.
 * If the account has a password, a one-hour reset link is emailed
 * (only the token's hash is stored). Google-created accounts have
 * no password and get no email — they sign in with Google.
 */
export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));
  const email = String(body.email || "").trim();
  const ok = NextResponse.json({
    ok: true,
    message: "If that email has an account with a password, a reset link is on its way. It expires in one hour.",
  });
  if (!email) return ok;
  try {
    const user = await findUserByEmail(email);
    if (user && (user.passwordHash || user.invitePending)) {
      const token = randomBytes(32).toString("hex");
      const tokenHash = createHash("sha256").update(token).digest("hex");
      await ensureSchema();
      await sql`
        INSERT INTO password_resets (token_hash, user_id, expires_at)
        VALUES (${tokenHash}, ${user.id}, now() + interval '1 hour')`;
      await sendPasswordResetEmail(user.email, token);
    }
  } catch (err) {
    console.warn("[forgot-password]", err instanceof Error ? err.message : err);
  }
  return ok;
}
