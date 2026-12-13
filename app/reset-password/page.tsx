"use client";

import { Suspense, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";

function ResetPasswordForm() {
  const token = useSearchParams().get("token") || "";
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [message, setMessage] = useState("");
  const [done, setDone] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch("/api/auth/reset-password", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token, password }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) { setMessage(data.error || "Could not reset your password."); return; }
    setDone(true);
    setMessage("Password changed. You can log in with your new password now.");
  }

  return (
    <div className="card">
      <h1>Set a new password</h1>
      {!token && <p>This link is missing its reset code. Please request a new one.</p>}
      {token && !done && (
        <form onSubmit={submit}>
          <label>New password (at least 8 characters)</label>
          <input
            type={showPassword ? "text" : "password"}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
            minLength={8}
            autoComplete="new-password"
          />
          <label style={{ display: "flex", alignItems: "center", gap: 6, fontWeight: "normal" }}>
            <input type="checkbox" checked={showPassword} onChange={(e) => setShowPassword(e.target.checked)} style={{ width: "auto" }} />
            Show password
          </label>
          <button type="submit">Set new password</button>
        </form>
      )}
      {message && <p>{message}</p>}
      <p>
        <Link href="/pupil/login">Pupil log in</Link>
        {" · "}
        <Link href="/forgot-password">Request a new reset link</Link>
      </p>
    </div>
  );
}

export default function ResetPasswordPage() {
  return (
    <Suspense fallback={<div className="card"><p>Loading…</p></div>}>
      <ResetPasswordForm />
    </Suspense>
  );
}
