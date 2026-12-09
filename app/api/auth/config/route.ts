import { NextResponse } from "next/server";
import { isGoogleConfigured } from "../../../../lib/auth";

/**
 * GET /api/auth/config — tells the login / signup pages whether
 * Google sign-in is configured, so the "Continue with Google"
 * button can show a clear "not configured" message instead of
 * sending the pupil to a broken Auth.js sign-in. No secrets are
 * returned — only a boolean.
 */
export async function GET() {
  return NextResponse.json({ google: isGoogleConfigured });
}
