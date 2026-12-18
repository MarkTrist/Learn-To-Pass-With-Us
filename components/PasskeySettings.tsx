"use client";
import { useEffect, useState } from "react";
import { startRegistration, browserSupportsWebAuthn } from "@simplewebauthn/browser";
import { readSession } from "../lib/client-session";

export default function PasskeySettings() {
  const [supported, setSupported] = useState(false);
  const [keys, setKeys] = useState<any[]>([]);
  const [msg, setMsg] = useState("");
  const userId = () => readSession()?.id;
  async function load() {
    const id = userId(); if (!id) return;
    const d = await fetch(`/api/passkeys/list?userId=${id}`).then(r => r.json()).catch(() => ({}));
    setKeys(d.passkeys || []);
  }
  useEffect(() => { setSupported(browserSupportsWebAuthn()); load(); }, []);
  async function setup() {
    setMsg("");
    try {
      const res = await fetch("/api/passkeys/register/options", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ userId: userId() }) });
      const data = await res.json();
      if (!res.ok) { setMsg(data.error); return; }
      const response = await startRegistration(data.options);
      const v = await fetch("/api/passkeys/register/verify", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ challengeId: data.challengeId, response, deviceName: navigator.platform || "This device" }) });
      const vd = await v.json();
      setMsg(v.ok ? "Fingerprint / face login is set up on this device." : vd.error);
      load();
    } catch { setMsg("Setup was cancelled — you can still log in as normal."); }
  }
  async function remove(id: string) {
    await fetch("/api/passkeys/list", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ userId: userId(), id }) });
    load();
  }
  if (!supported) return <div className="card"><h2>Fingerprint / face login</h2><p className="muted">This browser doesn't support passkeys — email and Google login still work as normal.</p></div>;
  return (
    <div className="card">
      <h2>Fingerprint / face login</h2>
      <p className="muted">Set up once on this device, then log in with your fingerprint or face. Your fingerprint never leaves your device, and email/Google login always still work.</p>
      <button type="button" onClick={setup}>Set up fingerprint / face login</button>
      {keys.length > 0 && <ul>{keys.map(k => <li key={k.id}>{k.deviceName || "Device"} — added {new Date(k.createdAt).toLocaleDateString("en-GB")} <button type="button" className="secondary" onClick={() => remove(k.id)}>Remove</button></li>)}</ul>}
      {msg && <p>{msg}</p>}
    </div>
  );
}

export function PasskeyPrompt() {
  const [show, setShow] = useState(false);
  useEffect(() => {
    if (!browserSupportsWebAuthn() || !readSession()?.id) return;
    if (localStorage.getItem("ltpwu-passkey-prompt-dismissed")) return;
    fetch(`/api/passkeys/list?userId=${readSession()?.id}`).then(r => r.json()).then(d => { if (!(d.passkeys || []).length) setShow(true); }).catch(() => {});
  }, []);
  if (!show) return null;
  return (
    <div className="card">
      <p><strong>Quicker login next time?</strong> Set up fingerprint / face login for this device in Settings — email and Google still work as backup.</p>
      <p><a href="/settings">Set up fingerprint login</a>{" "}
      <button type="button" className="secondary" onClick={() => { localStorage.setItem("ltpwu-passkey-prompt-dismissed", "1"); setShow(false); }}>Not now</button></p>
    </div>
  );
}
