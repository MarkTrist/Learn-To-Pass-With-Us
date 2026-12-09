/**
 * Auth — demo implementation + wiring notes for production.
 *
 * TODAY (demo, works out of the box):
 * - Sign-up / login forms store a demo session in localStorage (see
 *   components/TermsModal.tsx and app/signup/page.tsx).
 * - Instructor sign-up is gated server-side in app/api/auth/signup/route.ts
 *   by INSTRUCTOR_PASSCODE from env — never hard-code it here.
 *
 * TO GO LIVE — Google sign-in + biometrics:
 * 1. Install Auth.js:  npm install next-auth@beta
 * 2. In Google Cloud Console, create OAuth 2.0 credentials, add the
 *    authorised redirect URI for your Vercel domain, and set
 *    GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET / NEXTAUTH_SECRET in Vercel.
 * 3. Add a Google provider in an auth.ts at the project root, e.g.:
 *
 *      import NextAuth from "next-auth";
 *      import Google from "next-auth/providers/google";
 *      export const { handlers, auth, signIn, signOut } = NextAuth({
 *        providers: [Google],
 *        // Add a role (pupil/instructor) in the sign-in callback / profile.
 *      });
 *
 * 4. Biometrics / passkeys (WebAuthn): use a library such as
 *    @simplewebauthn/server + @simplewebauthn/browser, or Auth.js
 *    passkey support when available. The sign-in page already has a
 *    "Sign in with biometrics / passkey" button wired to a placeholder
 *    handler (app/login/page.tsx) — replace it with the real WebAuthn
 *    challenge/response flow. Biometrics never leave the user's device:
 *    only the public key is stored on the server.
 */

export const DEMO_SESSION_KEY = "ltpwu-demo-session";

export function isInstructorPasscodeConfigured() {
  return Boolean(process.env.INSTRUCTOR_PASSCODE);
}
