import { handlers } from "../../../../lib/auth";

/**
 * Auth.js route handlers — GET / POST /api/auth/*.
 * This is what signIn("google") from next-auth/react talks to:
 * it redirects the pupil to Google, Google redirects back here,
 * and Auth.js creates the session (see lib/auth.ts).
 */
export const { GET, POST } = handlers;
