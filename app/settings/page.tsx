"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import type { InstructorStatus } from "../../lib/types";
import {
  clearSession,
  readSession,
  SESSION_CHANGED_EVENT,
  type ClientSession,
} from "../../lib/client-session";

interface SavedAddress {
  label: string;
  address: string;
}

export default function SettingsPage() {
  const [session, setSession] = useState<ClientSession | null>(null);
  const [sessionChecked, setSessionChecked] = useState(false);
  const [message, setMessage] = useState("");
  const [status, setStatus] = useState<InstructorStatus | null>(null);
  const [statusMessage, setStatusMessage] = useState("");

  // Pupil details (only loaded for pupils).
  const [pupilLoading, setPupilLoading] = useState(false);
  const [pupilName, setPupilName] = useState("");
  const [homeAddress, setHomeAddress] = useState("");
  const [savedAddresses, setSavedAddresses] = useState<SavedAddress[]>([]);
  const [newLabel, setNewLabel] = useState("");
  const [newAddress, setNewAddress] = useState("");
  const [detailsMessage, setDetailsMessage] = useState("");

  // The signed-in user can change without a reload — e.g.
  // SessionSync replacing a stale record after a Google sign-in —
  // so re-read the session whenever it changes.
  useEffect(() => {
    setSession(readSession());
    setSessionChecked(true);
    const onChange = () => setSession(readSession());
    window.addEventListener(SESSION_CHANGED_EVENT, onChange);
    return () => window.removeEventListener(SESSION_CHANGED_EVENT, onChange);
  }, []);

  useEffect(() => {
    fetch("/api/settings")
      .then((r) => r.json())
      .then((d) =>
        setStatus(
          d.instructorStatus === "trainee" || d.instructorStatus === "adi"
            ? d.instructorStatus
            : "free",
        ),
      )
      .catch(() => setStatus("free"));
  }, []);

  useEffect(() => {
    if (session?.role !== "pupil" || !session?.id) return;
    setPupilLoading(true);
    fetch(`/api/pupil?pupilId=${encodeURIComponent(session.id)}`)
      .then((r) => r.json())
      .then((d) => {
        if (d.pupil) {
          setPupilName(d.pupil.name || "");
          setHomeAddress(d.pupil.homeAddress || "");
          setSavedAddresses(d.pupil.savedAddresses || []);
        }
      })
      .catch(() => {})
      .finally(() => setPupilLoading(false));
  }, [session?.id, session?.role]);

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
          : next === "trainee"
            ? "Saved — the site now shows you as a Trainee Driving Instructor."
            : "Saved — the site now shows lessons as free while you train.",
      );
    } else {
      setStatusMessage(data.error || "Could not save the instructor status.");
    }
  }

  async function saveDetails(e: React.FormEvent) {
    e.preventDefault();
    setDetailsMessage("");
    if (!session?.id) {
      setDetailsMessage("Please log in as a pupil to update your details.");
      return;
    }
    const res = await fetch("/api/pupil", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        pupilId: session.id,
        name: pupilName,
        homeAddress,
        savedAddresses,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setDetailsMessage(data.error || "Could not save your details.");
      return;
    }
    if (data.pupil) {
      setPupilName(data.pupil.name || "");
      setHomeAddress(data.pupil.homeAddress || "");
      setSavedAddresses(data.pupil.savedAddresses || []);
    }
    setDetailsMessage("Your details have been saved.");
  }

  function addSavedAddress() {
    if (!newAddress.trim()) return;
    setSavedAddresses([...savedAddresses, { label: newLabel.trim() || "Saved", address: newAddress.trim() }]);
    setNewLabel("");
    setNewAddress("");
  }

  function removeSavedAddress(index: number) {
    setSavedAddresses(savedAddresses.filter((_, i) => i !== index));
  }

  async function deleteAccount() {
    if (!confirm("Delete your account? This removes your profile and lessons and cannot be undone.")) return;
    const res = await fetch("/api/account", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ userId: session?.id || "" }) });
    const data = await res.json();
    setMessage(res.ok ? "Account deleted (demo). You have been signed out." : (data.error || "Could not delete account."));
    clearSession();
  }

  if (sessionChecked && !session?.id) {
    return (
      <div className="card">
        <h1>Settings</h1>
        <p>Please <Link href="/login">log in</Link> to see your settings.</p>
      </div>
    );
  }

  return (
    <div className="card">
      <h1>Settings</h1>

      {session?.role === "instructor" && (
        <>
          <h2>Instructor status</h2>
          <p className="muted">
            This is what pupils see on the home page — move it forward as you qualify. Right now, with no trainee licence,
            lessons are free while you train. If you take out a DVSA trainee licence, switch to “Trainee Driving
            Instructor”: the site must describe you that way — never “PDI” or “potential driving instructor” — and must not
            make it seem like you&apos;re fully qualified. The day you pass Part 3, switch to ADI. (Instructor only — in
            production this is restricted to the signed-in instructor.)
          </p>
          {status === null ? (
            <p>Loading current status…</p>
          ) : (
            <p>
              <button type="button" className={status === "free" ? "" : "secondary"} onClick={() => saveStatus("free")}>
                Free lessons while training
              </button>{" "}
              <button type="button" className={status === "trainee" ? "" : "secondary"} onClick={() => saveStatus("trainee")}>
                Trainee Driving Instructor
              </button>{" "}
              <button type="button" className={status === "adi" ? "" : "secondary"} onClick={() => saveStatus("adi")}>
                Approved Driving Instructor (ADI)
              </button>
            </p>
          )}
          {statusMessage && <p>{statusMessage}</p>}
          <p><Link href="/pupils">Pupils</Link> — see everyone who has signed up.</p>
        </>
      )}

      {session?.role === "pupil" && (
        <>
          <h2>My details</h2>
          {pupilLoading ? (
            <p>Loading your details…</p>
          ) : (
            <form onSubmit={saveDetails}>
              <label>Full name</label>
              <input value={pupilName} onChange={(e) => setPupilName(e.target.value)} required />
              <label>Home address</label>
              <input value={homeAddress} onChange={(e) => setHomeAddress(e.target.value)} required />
              <label>Saved addresses</label>
              {savedAddresses.length === 0 && (
                <p className="muted">No saved addresses yet — add one below and it will be offered as a pickup or drop-off when you book.</p>
              )}
              {savedAddresses.map((a, i) => (
                <p key={`${a.label}-${a.address}-${i}`}>
                  <strong>{a.label}:</strong> {a.address}{" "}
                  <button type="button" className="secondary" onClick={() => removeSavedAddress(i)}>Remove</button>
                </p>
              ))}
              <p>
                <label>Label <input value={newLabel} onChange={(e) => setNewLabel(e.target.value)} placeholder="e.g. College" /></label>{" "}
                <label>Address <input value={newAddress} onChange={(e) => setNewAddress(e.target.value)} placeholder="Full address" /></label>{" "}
                <button type="button" className="secondary" onClick={addSavedAddress} disabled={!newAddress.trim()}>Add address</button>
              </p>
              <p className="muted">Press “Save details” to save any changes, including added or removed addresses.</p>
              <button type="submit">Save details</button>
              {detailsMessage && <p>{detailsMessage}</p>}
            </form>
          )}
          <p><Link href="/licence">Licence and tests</Link> — update your theory test pass date and practical test date.</p>
        </>
      )}

      <h2>Delete account</h2>
      <p className="muted">Pupils and instructors can both delete their own accounts here. In production, deletion also removes the user from the database, cancels future lessons, and notifies the other party.</p>
      <button type="button" className="danger" onClick={deleteAccount}>Delete my account</button>
      {message && <p>{message}</p>}
    </div>
  );
}
