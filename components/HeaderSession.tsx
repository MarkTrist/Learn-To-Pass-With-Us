"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { signOut } from "next-auth/react";
import {
  clearSession,
  readSession,
  SESSION_CHANGED_EVENT,
  type ClientSession,
} from "../lib/client-session";

/**
 * HeaderSession — the header's sign-in state. Shows who is signed
 * in (name and role) with a Log out button, or the Log in link
 * when nobody is. Log out clears the localStorage record AND ends
 * the Google (Auth.js) session, if there is one, so a stale record
 * can never make the site show the wrong person's pages again.
 */
export default function HeaderSession() {
  const [session, setSession] = useState<ClientSession | null>(null);

  useEffect(() => {
    setSession(readSession());
    const onChange = () => setSession(readSession());
    window.addEventListener(SESSION_CHANGED_EVENT, onChange);
    return () => window.removeEventListener(SESSION_CHANGED_EVENT, onChange);
  }, []);

  async function logout() {
    clearSession();
    await signOut({ callbackUrl: "/" });
  }

  if (!session?.id) {
    return <Link href="/login">Log in</Link>;
  }

  return (
    <span>
      Signed in as {session.name || session.email}{" "}
      ({session.role === "instructor" ? "Instructor" : "Pupil"}){" "}
      <Link href="/settings" aria-label="Settings" title="Settings" style={{ verticalAlign: "middle" }}>
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ verticalAlign: "middle" }}>
          <circle cx="12" cy="12" r="3" />
          <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z" />
        </svg>
      </Link>{" "}
      <button type="button" className="secondary" onClick={logout}>
        Log out
      </button>
    </span>
  );
}
