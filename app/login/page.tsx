"use client";

import { useState } from "react";
import Link from "next/link";
import { signIn } from "next-auth/react";

export default function LoginPage() {
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState("");

  async function googleSignIn() {
    setMessage("");
    const cfg = await fetch("/api/auth/config").then((r) => r.json()).catch(() => ({ google: false }));
    if (!cfg.google) {
      setMessage("Google sign-in is not configured yet — set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in Vercel, then enable the Google provider (see README).");
      return;
    }
    await signIn("google", { callbackUrl: "/dashboard" });
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch("/api/auth/signup", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, name: "Returning user", role: "pupil", loginOnly: true }),
    });
    const data = await res.json();
    if (!res.ok) { setMessage(data.error || "Login failed."); return; }
    localStorage.setItem("ltpwu-demo-session", JSON.stringify(data.user));
    window.location.href = "/dashboard";
  }

  return (
    <div className="card">
      <h1>Log in</h1>
      <p className="muted">Log in with Google (when it is configured), or with the demo email login below — use the demo pupil email pupil@example.com to try it.</p>
      <form onSubmit={submit}>
        <label>Email</label>
        <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
        <button type="submit">Log in</button>
      </form>
      <p>
        <button type="button" className="secondary" onClick={() => setMessage("Biometric / passkey sign-in is a placeholder here. Wire it with WebAuthn (see lib/auth.ts) — your fingerprint or face never leaves your device.")}>
          Sign in with biometrics / passkey
        </button>
      </p>
      <p>
        <button type="button" className="secondary" onClick={googleSignIn}>
          Continue with Google
        </button>
      </p>
      {message && <p>{message}</p>}
      <p>No account yet? <Link href="/signup">Sign up</Link></p>
    </div>
  );
}
