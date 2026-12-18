"use client";

/** The official multi-colour Google "G", inline so no image file
 * or external request is needed. */
export function GoogleG() {
  return (
    <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true" style={{ verticalAlign: "-3px", marginRight: 8 }}>
      <path fill="#FFC107" d="M43.6 20.1H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 8 3l5.7-5.7C34.3 6.1 29.3 4 24 4 13 4 4 13 4 24s9 20 20 20 20-9 20-20c0-1.3-.1-2.6-.4-3.9z"/>
      <path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 8 3l5.7-5.7C34.3 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/>
      <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z"/>
      <path fill="#1976D2" d="M43.6 20.1H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C36.9 39.2 44 34 44 24c0-1.3-.1-2.6-.4-3.9z"/>
    </svg>
  );
}

import { useEffect, useState } from "react";
import { startAuthentication, browserSupportsWebAuthn } from "@simplewebauthn/browser";
import Link from "next/link";
import { signIn } from "next-auth/react";
import { writeSession } from "../lib/client-session";
import AddressInput from "./AddressInput";

type Role = "pupil" | "instructor";

async function googleSignIn(setMessage: (m: string) => void) {
  setMessage("");
  const cfg = await fetch("/api/auth/config").then((r) => r.json()).catch(() => ({ google: false }));
  if (!cfg.google) {
    setMessage("Google sign-in is not configured yet — set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in Vercel, then enable the Google provider (see README).");
    return;
  }
  await signIn("google", { callbackUrl: "/schedule" });
}

/**
 * Sign-up form for one fixed role — no role picker. Pupils get the
 * home-address fields; instructors get the passcode field instead.
 * Used by /pupil/signup and /instructor/signup.
 */
export function SignupForm({ role }: { role: Role }) {
  const isPupil = role === "pupil";
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [passcode, setPasscode] = useState("");
  const [homeAddress, setHomeAddress] = useState("");
  const [altLabel, setAltLabel] = useState("");
  const [altAddress, setAltAddress] = useState("");
  const [message, setMessage] = useState("");

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setMessage("");
    const savedAddresses = altAddress.trim() ? [{ label: altLabel.trim() || "Other", address: altAddress.trim() }] : [];
    const res = await fetch("/api/auth/signup", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, email, password, role, passcode: !isPupil ? passcode : undefined, homeAddress: isPupil ? homeAddress : undefined, savedAddresses }),
    });
    const data = await res.json();
    if (!res.ok) {
      setMessage(data.error || "Sign-up failed. Please try again.");
      return;
    }
    // Write the session through the shared helper so every page
    // (including the Terms splash) is told the session changed.
    writeSession(data.user);
    setMessage(isPupil
      ? "Account created. Please agree to the terms on the next screen."
      : "Instructor account created.");
    window.location.href = "/schedule";
  }

  return (
    <div className="card">
      <h1>{isPupil ? "Sign up as a pupil" : "Sign up as an instructor"}</h1>
      <p className="muted">{isPupil
        ? "Create your pupil account to book lessons and track your progress."
        : "Create your instructor account. You need the passcode set by the school."}</p>
      <form onSubmit={submit}>
        <label>Full name</label>
        <input value={name} onChange={(e) => setName(e.target.value)} required />
        <label>Email</label>
        <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
        <label>Password (at least 8 characters)</label>
        <input type={showPassword ? "text" : "password"} value={password} onChange={(e) => setPassword(e.target.value)} required minLength={8} autoComplete="new-password" />
        <label style={{ display: "flex", alignItems: "center", gap: 6, fontWeight: "normal" }}>
          <input type="checkbox" checked={showPassword} onChange={(e) => setShowPassword(e.target.checked)} style={{ width: "auto" }} />
          Show password
        </label>
        {isPupil && (
          <>
            <label>Full home address</label>
            <AddressInput value={homeAddress} onChange={setHomeAddress} placeholder="Start typing your address and pick it from the list" required />
            <p className="muted">Required — it is used for pickup / drop-off and to work out travel time between lessons.</p>
            <label>Alternative address — label (optional, e.g. College)</label>
            <input value={altLabel} onChange={(e) => setAltLabel(e.target.value)} placeholder="College / Work" />
            <label>Alternative address (optional)</label>
            <AddressInput value={altAddress} onChange={setAltAddress} placeholder="Full address, if you sometimes want pickup or drop-off somewhere else" />
          </>
        )}
        {!isPupil && (
          <>
            <label>Instructor passcode</label>
            <input type="password" value={passcode} onChange={(e) => setPasscode(e.target.value)} required autoComplete="off" />
            <p className="muted">Instructors need the passcode set by the school. It is checked on the server, never in the browser code.</p>
          </>
        )}
        <p><label><input type="checkbox" required style={{ width: "auto" }} /> I have read the <Link href="/terms">terms and conditions</Link></label></p>
        <button type="submit">Create account</button>
      </form>
      {isPupil ? (
        <>
          <p className="muted">Google sign-up: signing in with Google creates a pupil account.</p>
          <button type="button" className="secondary" onClick={() => googleSignIn(setMessage)}>
            <GoogleG />Continue with Google
          </button>
        </>
      ) : (
        <p className="muted">Already an instructor? <Link href="/instructor/login">Log in</Link> — you can use Google there with the same email and keep your instructor role.</p>
      )}
      {message && <p>{message}</p>}
      <p>Already have an account? <Link href={isPupil ? "/pupil/login" : "/instructor/login"}>Log in</Link></p>
    </div>
  );
}

/**
 * Log-in form for one fixed role. The email log-in looks the account
 * up and refuses it (with a link to the other log-in) when the email
 * belongs to the other role, so a pupil cannot land on the instructor
 * side by mistake, or the other way round.
 * Used by /pupil/login and /instructor/login.
 */
export function LoginForm({ role }: { role: Role }) {
  const isPupil = role === "pupil";
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [message, setMessage] = useState("");
  const [wrongRole, setWrongRole] = useState(false);
  const [passkeySupported, setPasskeySupported] = useState(false);
  useEffect(() => { setPasskeySupported(browserSupportsWebAuthn()); }, []);
  async function passkeyLogin() {
    setMessage(""); setWrongRole(false);
    try {
      const res = await fetch("/api/passkeys/login/options", { method: "POST" });
      const data = await res.json();
      const response = await startAuthentication(data.options);
      const v = await fetch("/api/passkeys/login/verify", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ challengeId: data.challengeId, response }) });
      const vd = await v.json();
      if (!v.ok) { setMessage(vd.error || "Fingerprint login didn't work — log in normally instead."); return; }
      if (vd.user?.role && vd.user.role !== role) { setWrongRole(true); setMessage(`That fingerprint belongs to a ${vd.user.role} account.`); return; }
      writeSession(vd.user);
      window.location.href = "/schedule";
    } catch { setMessage("Fingerprint login was cancelled or isn't set up yet — log in normally, then set it up in Settings."); }
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setMessage("");
    setWrongRole(false);
    const res = await fetch("/api/auth/signup", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password, name: "Returning user", role, loginOnly: true }),
    });
    const data = await res.json();
    if (!res.ok) { setMessage(data.error || "Login failed."); return; }
    if (data.user?.role && data.user.role !== role) {
      setWrongRole(true);
      setMessage(`That email belongs to a ${data.user.role} account.`);
      return;
    }
    // Write the session through the shared helper so every page
    // (including the Terms splash) is told the session changed.
    writeSession(data.user);
    window.location.href = "/schedule";
  }

  return (
    <div className="card">
      <h1>{isPupil ? "Pupil log in" : "Instructor log in"}</h1>
      <p className="muted">{isPupil
        ? "Log in to book lessons and see your progress."
        : "Log in to your instructor account."}</p>
      <form onSubmit={submit}>
        <label>Email</label>
        <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
        <label>Password</label>
        <input type={showPassword ? "text" : "password"} value={password} onChange={(e) => setPassword(e.target.value)} required autoComplete="current-password" />
        <label style={{ display: "flex", alignItems: "center", gap: 6, fontWeight: "normal" }}>
          <input type="checkbox" checked={showPassword} onChange={(e) => setShowPassword(e.target.checked)} style={{ width: "auto" }} />
          Show password
        </label>
        <button type="submit">Log in</button>
      </form>
      <p>
        {passkeySupported && (
          <button type="button" className="secondary" onClick={passkeyLogin}>
            Log in with fingerprint / face
          </button>
        )}
      </p>
      <p>
        <button type="button" className="secondary" onClick={() => googleSignIn(setMessage)}>
          <GoogleG />Continue with Google
        </button>
      </p>
      {isPupil && <p className="muted">Accounts created with Google sign in with Google instead — use the button above.</p>}
      {!isPupil && (
        <p className="muted">Google sign-in keeps the role already on your account — instructors who signed up with the passcode can use Google with the same email.</p>
      )}
      {message && <p>{message}</p>}
      {wrongRole && (
        <p><Link href={isPupil ? "/instructor/login" : "/pupil/login"}>Go to the {isPupil ? "instructor" : "pupil"} log in instead →</Link></p>
      )}
      <p><Link href="/forgot-password">Forgot your password?</Link></p>
      <p>No account yet? <Link href={isPupil ? "/pupil/signup" : "/instructor/signup"}>Sign up</Link></p>
    </div>
  );
}
