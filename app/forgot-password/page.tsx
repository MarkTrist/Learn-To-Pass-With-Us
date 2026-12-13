"use client";

import { useState } from "react";
import Link from "next/link";

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState("");

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch("/api/auth/forgot-password", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email }),
    });
    const data = await res.json().catch(() => ({}));
    setMessage(data.message || "If that email has an account with a password, a reset link is on its way.");
  }

  return (
    <div className="card">
      <h1>Forgot your password?</h1>
      <p className="muted">
        Enter the email you signed up with and we will send you a link to set a new
        password. The link expires in one hour. If you signed up with Google, use
        Continue with Google on the log-in page instead.
      </p>
      <form onSubmit={submit}>
        <label>Email</label>
        <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
        <button type="submit">Send reset link</button>
      </form>
      {message && <p>{message}</p>}
      <p><Link href="/pupil/login">Back to pupil log in</Link></p>
    </div>
  );
}
