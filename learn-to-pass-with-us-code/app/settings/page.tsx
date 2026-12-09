"use client";

import { useState } from "react";

export default function SettingsPage() {
  const [message, setMessage] = useState("");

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
      <p className="muted">Pupils and instructors can both delete their own accounts here. In production, deletion also removes the user from the database, cancels future lessons, and notifies the other party.</p>
      <button type="button" className="danger" onClick={deleteAccount}>Delete my account</button>
      {message && <p>{message}</p>}
    </div>
  );
}
