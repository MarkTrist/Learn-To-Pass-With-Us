"use client";

import { useState } from "react";
import Link from "next/link";
import { signIn } from "next-auth/react";

export default function SignupPage() {
  const [role, setRole] = useState<"pupil" | "instructor">("pupil");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [passcode, setPasscode] = useState("");
  const [homeAddress, setHomeAddress] = useState("");
  const [altLabel, setAltLabel] = useState("");
  const [altAddress, setAltAddress] = useState("");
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
    setMessage("");
    const savedAddresses = altAddress.trim() ? [{ label: altLabel.trim() || "Other", address: altAddress.trim() }] : [];
    const res = await fetch("/api/auth/signup", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, email, role, passcode: role === "instructor" ? passcode : undefined, homeAddress: role === "pupil" ? homeAddress : undefined, savedAddresses }),
    });
    const data = await res.json();
    if (!res.ok) {
      setMessage(data.error || "Sign-up failed. Please try again.");
      return;
    }
    // Demo session — replace with Auth.js / a real session cookie in production.
    localStorage.setItem("ltpwu-demo-session", JSON.stringify(data.user));
    setMessage(role === "pupil"
      ? "Account created. Please agree to the terms on the next screen."
      : "Instructor account created.");
    window.location.href = "/dashboard";
  }

  return (
    <div className="card">
      <h1>Sign up</h1>
      <p className="muted">Choose whether you are a pupil or an instructor.</p>
      <form onSubmit={submit}>
        <label>Role</label>
        <select value={role} onChange={(e) => setRole(e.target.value as "pupil" | "instructor")}>
          <option value="pupil">Pupil</option>
          <option value="instructor">Instructor</option>
        </select>
        <label>Full name</label>
        <input value={name} onChange={(e) => setName(e.target.value)} required />
        <label>Email</label>
        <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
        {role === "pupil" && (
          <>
            <label>Full home address</label>
            <input value={homeAddress} onChange={(e) => setHomeAddress(e.target.value)} placeholder="House number, street, town, postcode" required />
            <p className="muted">Required — it is used for pickup / drop-off and to work out travel time between lessons.</p>
            <label>Alternative address — label (optional, e.g. College)</label>
            <input value={altLabel} onChange={(e) => setAltLabel(e.target.value)} placeholder="College / Work" />
            <label>Alternative address (optional)</label>
            <input value={altAddress} onChange={(e) => setAltAddress(e.target.value)} placeholder="Full address, if you sometimes want pickup or drop-off somewhere else" />
          </>
        )}
        {role === "instructor" && (
          <>
            <label>Instructor passcode</label>
            <input type="password" value={passcode} onChange={(e) => setPasscode(e.target.value)} required autoComplete="off" />
            <p className="muted">Instructors need the passcode set by the school. It is checked on the server, never in the browser code.</p>
          </>
        )}
        <p><label><input type="checkbox" required style={{ width: "auto" }} /> I have read the <Link href="/terms">terms and conditions</Link></label></p>
        <button type="submit">Create account</button>
      </form>
      <p className="muted">Google sign-up: signing in with Google creates a pupil account. Instructors still sign up with the passcode above.</p>
      <button type="button" className="secondary" onClick={googleSignIn}>
        Continue with Google
      </button>
      {message && <p>{message}</p>}
      <p>Already have an account? <Link href="/login">Log in</Link></p>
    </div>
  );
}
