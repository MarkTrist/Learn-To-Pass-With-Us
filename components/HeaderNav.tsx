"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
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
  const pathname = usePathname();

  const item = (href: string, label: string) => (
    <Link
      key={href}
      href={href}
      className={`nav-btn${href === "/book" ? " nav-btn-primary" : ""}${pathname === href || pathname.startsWith(`${href}/`) ? " nav-btn-active" : ""}`}
      aria-current={pathname === href ? "page" : undefined}
    >
      {label}
    </Link>
  );

  useEffect(() => {
    setSession(readSession());
    const onChange = () => setSession(readSession());
    window.addEventListener(SESSION_CHANGED_EVENT, onChange);
    return () => window.removeEventListener(SESSION_CHANGED_EVENT, onChange);
  }, []);

  if (session?.role === "instructor") {
    return (
      <>
        {item("/schedule", "Schedule")}
        {item("/book", "Book a lesson")}
        {item("/pupils", "Pupils")}
        {item("/routes", "Routes")}
        {item("/messages", "Messages")}
        {item("/dashboard", "Dashboard")}
      </>
    );
  }

  if (session?.role === "pupil") {
    return (
      <>
        {item("/schedule", "Schedule")}
        {item("/book", "Book a lesson")}
        {item("/progress", "Progress")}
        {item("/routes", "Routes")}
        {item("/hours", "My hours")}
        {item("/messages", "Messages")}
        {item("/licence", "Licence")}
        {item("/dashboard", "Dashboard")}
      </>
    );
  }

  return (
    <>
      {item("/book", "Book a lesson")}
      {item("/schedule", "Schedule")}
      {item("/progress", "Progress")}
      {item("/messages", "Messages")}
      {item("/licence", "Licence")}
      {item("/dashboard", "Dashboard")}
    </>
  );
}
