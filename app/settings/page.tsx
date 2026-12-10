"use client";

import { useEffect, useState } from "react";
import type { InstructorStatus } from "../../lib/types";

export default function SettingsPage() {
  const [message, setMessage] = useState("");
  const [status, setStatus] = useState<InstructorStatus | null>(null);
  const [statusMessage, setStatusMessage] = useState("");

  useEffect(() => {
    fetch("/api/settings")
      .then((r) => r.json())
      .then((d) => setStatus(d.instructorStatus === "adi" ? "adi" : "trainee"))
      .catch(() => setStatus("trainee"));
  }, []);

  async function saveStatus(next: InstructorStatus) {
    setStatusMessage("");
    const res = await fetch("/api/settings", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ instructorStatus: next }),
    });
    const data = await res.json();
    if (res.ok) {
      setStatus(data.instructorStatus);
      setStatusMessage(
        next === "adi"
          ? "Saved — the site now shows you as an Approved Driving Instructor (ADI)."
          : "Saved — the site now shows you as a Trainee Driving Instructor.",
      );
    } else {
      setStatusMessage(data.error || "Could not save the instructor status.");
    }
  }

  async function deleteAccount() {
    if (!confirm("Delete your account? This removes your profile and lessons and cannot be undone.")) return;
    const res = await fetch("/api/account", { method: "DELETE" });
    const data = await res.json();
    setMessage(res.ok ? "Account deleted (demo). You have been signed out." : (data.error || "Could not delete account."));
    try { localStorage.removeItem("ltpwu-demo-session"); } catch {}
  }

  return (
    <div className="card">
      <h1>Settings</h1>
      <h2>Instructor status</h2>
      <p className="muted">
        This is what pupils see on the home page. While you hold a DVSA trainee licence the site must describe you as a
        “trainee driving instructor” — never “PDI” or “potential driving instructor” — and must not make it seem like
        you&apos;re fully qualified. The day you pass Part 3, switch this to ADI and the home page will show you as an
        Approved Driving Instructor instead. (Instructor only — in production this is restricted to the
        signed-in instructor.)
      </p>
      {status === null ? (
        <p>Loading current status…</p>
      ) : (
        <p>
          <button type="button" className={status === "trainee" ? "" : "secondary"} onClick={() => saveStatus("trainee")}>
            Trainee Driving Instructor
          </button>{" "}
          <button type="button" className={status === "adi" ? "" : "secondary"} onClick={() => saveStatus("adi")}>
            Approved Driving Instructor (ADI)
          </button>
        </p>
      )}
      {statusMessage && <p>{statusMessage}</p>}
      <h2>Delete account</h2>
      <p className="muted">Pupils and instructors can both delete their own accounts here. In production, deletion also removes the user from the database, cancels future lessons, and notifies the other party.</p>
      <button type="button" className="danger" onClick={deleteAccount}>Delete my account</button>
      {message && <p>{message}</p>}
    </div>
  );
}
