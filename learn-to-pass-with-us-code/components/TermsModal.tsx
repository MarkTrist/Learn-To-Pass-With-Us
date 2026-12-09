"use client";

import { useEffect, useState } from "react";

/**
 * Terms splash for new pupils. Shown until they agree.
 * The agreement is stored in localStorage in this demo; in production,
 * store termsAcceptedAt on the user record (see lib/types.ts).
 */
export default function TermsModal() {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    try {
      const session = JSON.parse(localStorage.getItem("ltpwu-demo-session") || "null");
      if (session?.role === "pupil" && !session?.termsAcceptedAt) setOpen(true);
    } catch {
      // No session yet — the sign-up page shows the same terms.
    }
  }, []);

  if (!open) return null;

  function agree() {
    try {
      const session = JSON.parse(localStorage.getItem("ltpwu-demo-session") || "{}");
      session.termsAcceptedAt = new Date().toISOString();
      localStorage.setItem("ltpwu-demo-session", JSON.stringify(session));
    } catch {}
    setOpen(false);
  }

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Terms and conditions">
      <div className="modal">
        <h2>Terms and Conditions</h2>
        <p>Please read and agree to these terms before using Learn To Pass With Us.</p>
        <p className="muted">
          This is a placeholder summary for the demo. Replace it with Mark&apos;s
          full terms before going live: lesson prices and payment, cancellation
          notice, licence and eyesight requirements, and what happens if a
          lesson is missed.
        </p>
        <ul>
          <li>You must hold a valid UK provisional driving licence.</li>
          <li>Lessons are paid by card (Stripe) or in cash on the day.</li>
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
