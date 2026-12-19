/**
 * Client-side session — the "who is signed in" record every page
 * reads. It lives in localStorage under the same key the email
 * log-in forms write ("ltpwu-demo-session", see
 * components/AuthForms.tsx and lib/auth.ts DEMO_SESSION_KEY).
 *
 * There are two ways to sign in, and they must agree:
 *  - Email log-in writes this record directly (AuthForms).
 *  - Google sign-in creates an Auth.js server session (a cookie),
 *    which does NOT touch localStorage — components/SessionSync.tsx
 *    copies it into this record from GET /api/auth/me, so a Google
 *    sign-in replaces any stale record left behind (for example a
 *    deleted test pupil's session).
 *
 * Pages read this record into state and re-read it whenever the
 * SESSION_CHANGED_EVENT fires, so a sign-in or sign-out updates
 * every page without a reload.
 */

export interface ClientSession {
  id?: string;
  name?: string;
  email?: string;
  role?: "pupil" | "instructor";
  /** Set when the pupil agreed the Terms (see TermsModal). */
  termsAcceptedAt?: string | null;
}

export const SESSION_STORAGE_KEY = "ltpwu-demo-session";
export const SESSION_CHANGED_EVENT = "ltpwu-session-changed";
/** Fired after a thread is opened/replied to, so the header can
 * refresh its unread-messages badge straight away. */
export const MESSAGES_READ_EVENT = "ltpwu-messages-read";

export function readSession(): ClientSession | null {
  try {
    const s = JSON.parse(localStorage.getItem(SESSION_STORAGE_KEY) || "null");
    return s && typeof s === "object" ? (s as ClientSession) : null;
  } catch {
    return null;
  }
}

/** Write a session (merging over any existing record, so fields this
 *  caller does not manage — e.g. termsAcceptedAt — survive) and tell
 *  every page to re-read it. */
export function writeSession(patch: ClientSession): void {
  const next = { ...(readSession() || {}), ...patch };
  try {
    localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Storage unavailable — the pages just keep the old record.
  }
  window.dispatchEvent(new Event(SESSION_CHANGED_EVENT));
}

export function clearSession(): void {
  try {
    localStorage.removeItem(SESSION_STORAGE_KEY);
  } catch {
    // Nothing to clear.
  }
  window.dispatchEvent(new Event(SESSION_CHANGED_EVENT));
}
