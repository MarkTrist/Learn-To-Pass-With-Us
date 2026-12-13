"use client";

import { useEffect } from "react";
import { readSession, writeSession } from "../lib/client-session";

/**
 * SessionSync — mounted once in the root layout, on every page.
 *
 * Google sign-in (Auth.js) creates a server session but never
 * touches the localStorage record the pages read, so without this
 * a Google sign-in leaves whatever record was there before — for
 * example a deleted test pupil's session, which made the site show
 * an instructor the pupil's pages. This component asks
 * GET /api/auth/me who the Google session belongs to and, when it
 * differs from the stored record, writes it into localStorage (and
 * every page re-reads it via the session-changed event).
 *
 * Email log-in users have no Auth.js session, so /api/auth/me
 * answers 401 for them and this component does nothing — their
 * localStorage record is left exactly as the log-in form wrote it.
 */
export default function SessionSync() {
  useEffect(() => {
    let stopped = false;
    fetch("/api/auth/me")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (stopped || !d?.user?.id) return;
        const current = readSession();
        if (current?.id !== d.user.id || current?.role !== d.user.role || (d.user.termsAcceptedAt && current?.termsAcceptedAt !== d.user.termsAcceptedAt)) {
          writeSession({
            id: d.user.id,
            name: d.user.name,
            email: d.user.email,
            role: d.user.role,
            termsAcceptedAt: d.user.termsAcceptedAt ?? current?.termsAcceptedAt ?? null,
          });
        }
      })
      .catch(() => {
        // /api/auth/me failing just means "no Google session" —
        // the stored record stays as it is.
      });
    return () => {
      stopped = true;
    };
  }, []);
  return null;
}
