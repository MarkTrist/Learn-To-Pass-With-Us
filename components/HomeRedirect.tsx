"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { readSession, SESSION_CHANGED_EVENT } from "../lib/client-session";

/**
 * HomeRedirect — signed-in pupils and the instructor land on their
 * Schedule, not the public homepage. The homepage is for signed-out
 * visitors (intro, sign-up). Runs on mount and whenever the session
 * changes (Google sign-in syncs the session after load).
 */
export default function HomeRedirect() {
  const router = useRouter();

  useEffect(() => {
    const check = () => {
      if (readSession()?.role) router.replace("/schedule");
    };
    check();
    window.addEventListener(SESSION_CHANGED_EVENT, check);
    return () => window.removeEventListener(SESSION_CHANGED_EVENT, check);
  }, [router]);

  return null;
}
