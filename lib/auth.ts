import NextAuth from "next-auth";
import Google from "next-auth/providers/google";
import { addUser, findUserByEmail, sendWelcomeMessage, updateUser } from "./data";
import type { Role } from "./types";
import { sendNewPupilEmail } from "./email";
import { sendNewPupilPush } from "./push";

/**
 * Auth.js (NextAuth v5) — Google sign-in.
 *
 * Everything secret comes from environment variables only:
 *   GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET — Google Cloud Console →
 *     OAuth 2.0 credentials (see README).
 *   NEXTAUTH_URL — the site's own URL, e.g.
 *     https://learn-to-pass-with-us.vercel.app
 *   NEXTAUTH_SECRET (or AUTH_SECRET) — random secret, e.g.
 *     `openssl rand -base64 32`. Required in production.
 *
 * Google sign-in is only offered when BOTH Google env vars are set
 * (see isGoogleConfigured, and GET /api/auth/config). When they are
 * not set, the Google buttons show a "not configured" message
 * instead of calling signIn, and the demo email login on
 * /login keeps working.
 *
 * New Google users are created as PUPILS by default. Google sign-in
 * never makes anyone an instructor — instructors still sign up
 * with the passcode (app/api/auth/signup). If a Google email
 * already belongs to an existing user, that user keeps their role.
 *
 * Biometrics / passkeys (WebAuthn) are NOT wired here yet — the
 * button on /login is still a placeholder. When they are added,
 * they use @simplewebauthn/* and a passkey stored against the
 * Auth.js user id; a fingerprint or face never leaves the device.
 */

export const DEMO_SESSION_KEY = "ltpwu-demo-session";

export function isInstructorPasscodeConfigured() {
  return Boolean(process.env.INSTRUCTOR_PASSCODE);
}

export const isGoogleConfigured = Boolean(
  process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET,
);

declare module "next-auth" {
  interface Session {
    user: {
      id: string;
      role: Role;
      name?: string | null;
      email?: string | null;
      image?: string | null;
    };
  }
}

export const { handlers, auth, signIn, signOut } = NextAuth({
  // Auth.js v5 reads AUTH_SECRET; NEXTAUTH_SECRET is kept as a
  // fallback so the documented env var name keeps working.
  secret: process.env.AUTH_SECRET ?? process.env.NEXTAUTH_SECRET,
  // Required on Vercel (the host is the Vercel domain, not localhost).
  trustHost: true,
  // Pass the credentials explicitly: Auth.js's Google provider
  // otherwise reads AUTH_GOOGLE_ID / AUTH_GOOGLE_SECRET, not the
  // GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET names documented here.
  providers: isGoogleConfigured
    ? [
        Google({
          clientId: process.env.GOOGLE_CLIENT_ID as string,
          clientSecret: process.env.GOOGLE_CLIENT_SECRET as string,
        }),
      ]
    : [],
  callbacks: {
    async jwt({ token, user }) {
      if (user?.email) {
        const record = await findUserByEmail(user.email);
        if (record) (token as unknown as { role?: Role }).role = record.role;
      }
      return token;
    },
    async session({ session, token }) {
      if (session.user) {
        session.user.id = token.sub ?? session.user.id;
        session.user.role = (token as unknown as { role?: Role }).role ?? "pupil";
      }
      return session;
    },
  },
  events: {
    async signIn({ user }) {
      if (!user.email) return;
      const existing = await findUserByEmail(user.email);
      if (existing?.invitePending) {
        // Pupil Mark added by hand signed in with Google instead
        // of the invite link — the invite is no longer pending.
        await updateUser(existing.id, { invitePending: false }).catch(() => undefined);
      }
      if (!existing) {
        // New Google user — a pupil by default (see header comment).
        const newPupil = {
          id: `user-${Date.now()}`,
          name: user.name || "New pupil",
          email: user.email,
          role: "pupil" as const,
          termsAcceptedAt: null,
          createdAt: new Date().toISOString(),
        };
        await addUser(newPupil);
        // Tell Mark — best-effort, never blocks sign-in.
        await sendWelcomeMessage(newPupil).catch(() => undefined);
        await sendNewPupilEmail(newPupil).catch(() => undefined);
        await sendNewPupilPush(newPupil.name).catch(() => undefined);
      }
    },
  },
});
