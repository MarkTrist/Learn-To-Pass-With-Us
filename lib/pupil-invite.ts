import { createHash, randomBytes } from "node:crypto";
import { ensureSchema, sql } from "./db";
import { sendPupilInviteEmail } from "./email";
import type { User } from "./types";

/**
 * Invite links for pupils Mark adds by hand (Jan 2027).
 *
 * Reuses the password_resets table/mechanism: only the token's
 * SHA-256 hash is stored, the link is single-use, and setting a
 * password invalidates every other outstanding link for that
 * pupil (app/api/auth/reset-password). Invite links last 7 days
 * (password-reset links last 1 hour). Sending a fresh invite
 * invalidates any earlier unused invite/reset link, so only the
 * newest link works.
 */

export const INVITE_EXPIRY_DAYS = 7;

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL || "https://learn-to-pass-with-us.vercel.app";

export interface InviteResult {
  inviteLink: string;
  /** Ready-to-send text Mark can WhatsApp/text himself. */
  copyText: string;
  /** Whether EmailJS accepted the invite email. */
  emailSent: boolean;
}

export async function createAndSendInvite(pupil: User): Promise<InviteResult> {
  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  await ensureSchema();
  // Only the newest link should work.
  await sql`UPDATE password_resets SET used_at = now() WHERE user_id = ${pupil.id} AND used_at IS NULL`;
  await sql`
    INSERT INTO password_resets (token_hash, user_id, expires_at)
    VALUES (${tokenHash}, ${pupil.id}, now() + interval '7 days')`;
  const inviteLink = `${SITE_URL}/reset-password?token=${token}`;
  const firstName = (pupil.name || "").trim().split(/\s+/)[0] || "there";
  const copyText =
    `Hi ${firstName}, I've set up your Learn To Pass With Us account for you. ` +
    `Set your password here: ${inviteLink} ` +
    `(the link works once and expires in ${INVITE_EXPIRY_DAYS} days). ` +
    `Then log in at ${SITE_URL}/pupil/login${pupil.email ? ` with your email (${pupil.email})` : ""} and the password you choose. ` +
    `You can see your lessons, book new ones and message me there. — Mark`;
  const emailSent = pupil.email ? await sendPupilInviteEmail(pupil, inviteLink).catch(() => false) : false;
  return { inviteLink, copyText, emailSent };
}
