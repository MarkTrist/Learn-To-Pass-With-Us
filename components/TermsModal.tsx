"use client";

import { useEffect, useState } from "react";
import {
  readSession,
  writeSession,
  SESSION_CHANGED_EVENT,
} from "../lib/client-session";

/**
 * Terms splash for new pupils. Shown until they agree — on whatever
 * page they are on, not just the home page.
 *
 * The agreement is stored on the pupil's account
 * (users.terms_accepted_at via POST /api/terms/accept) and copied
 * into the session record at log-in, so it shows once ever. The
 * check re-runs whenever the session changes (sign-up, log-in,
 * Google sign-in), because the session can be written after this
 * component first mounts.
 */
export default function TermsModal() {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const check = () => {
      const session = readSession();
      setOpen(session?.role === "pupil" && !session?.termsAcceptedAt);
    };
    check();
    window.addEventListener(SESSION_CHANGED_EVENT, check);
    return () => window.removeEventListener(SESSION_CHANGED_EVENT, check);
  }, []);

  if (!open) return null;

  async function agree() {
    const session = readSession();
    const now = new Date().toISOString();
    // Store on the account so it is once ever, any device; the
    // session copy hides the splash immediately either way.
    writeSession({ termsAcceptedAt: now });
    setOpen(false);
    if (session?.id) {
      try {
        const res = await fetch("/api/terms/accept", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ userId: session.id }),
        });
        const data = await res.json().catch(() => null);
        if (data?.termsAcceptedAt) writeSession({ termsAcceptedAt: data.termsAcceptedAt });
      } catch {
        // Offline — splash stays hidden on this device and will
        // reappear elsewhere until the account records it.
      }
    }
  }

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Terms and conditions">
      <div className="modal">
        <h2>Terms and Conditions</h2>
        <p>Please read and agree to these terms before using Learn To Pass With Us.</p>
        <p className="muted">
          Lessons are currently free of charge while your instructor trains to become a fully qualified ADI. The full
          terms explain the prices that will apply once qualified, cancellation notice, and licence and eyesight
          requirements.
        </p>
        <ul>
          <li>You must hold a valid UK provisional driving licence.</li>
          <li>Lessons are currently free of charge — no payment is taken.</li>
          <li>Your instructor is not yet insured as a driving instructor, so before a lesson in his car you must arrange your own temporary learner driver insurance covering you to drive it, and show proof of cover.</li>
          <li>Please give at least 48 hours&apos; notice to cancel or amend a lesson.</li>
        </ul>
        <p>
          Full terms: <a href="/terms">Read the terms and conditions</a>
        </p>
        <button onClick={agree}>I agree to the terms and conditions</button>
      </div>
    </div>
  );
}
