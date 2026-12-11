"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  readSession,
  SESSION_CHANGED_EVENT,
  type ClientSession,
} from "../lib/client-session";

/**
 * HeaderNav — the top-bar links, which depend on who is signed in.
 *
 * The instructor's portal has a Pupils tab (each pupil's profile
 * holds their progress, licence checks, pricing and hours) and no
 * Licence or Progress tab — those live on the pupil profile for
 * him. Pupils get Progress, My hours and Licence. Logged-out
 * visitors get the general set. The session is re-read whenever it
 * changes, so signing in or out swaps the tabs without a reload.
 */
export default function HeaderNav() {
  const [session, setSession] = useState<ClientSession | null>(null);

  useEffect(() => {
    setSession(readSession());
    const onChange = () => setSession(readSession());
    window.addEventListener(SESSION_CHANGED_EVENT, onChange);
    return () => window.removeEventListener(SESSION_CHANGED_EVENT, onChange);
  }, []);

  if (session?.role === "instructor") {
    return (
      <>
        <Link href="/book">Book a lesson</Link>
        <Link href="/schedule">Schedule</Link>
        <Link href="/pupils">Pupils</Link>
        <Link href="/messages">Messages</Link>
        <Link href="/dashboard">Dashboard</Link>
      </>
    );
  }

  if (session?.role === "pupil") {
    return (
      <>
        <Link href="/book">Book a lesson</Link>
        <Link href="/schedule">Schedule</Link>
        <Link href="/progress">Progress</Link>
        <Link href="/hours">My hours</Link>
        <Link href="/messages">Messages</Link>
        <Link href="/licence">Licence</Link>
        <Link href="/dashboard">Dashboard</Link>
      </>
    );
  }

  return (
    <>
      <Link href="/book">Book a lesson</Link>
      <Link href="/schedule">Schedule</Link>
      <Link href="/progress">Progress</Link>
      <Link href="/messages">Messages</Link>
      <Link href="/licence">Licence</Link>
      <Link href="/dashboard">Dashboard</Link>
    </>
  );
}
