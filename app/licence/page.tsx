"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  readSession,
  SESSION_CHANGED_EVENT,
  type ClientSession,
} from "../../lib/client-session";

interface PupilRecord {
  id: string;
  name: string;
  theoryPassDate?: string;
  theoryExpiryDate?: string | null;
  theoryExpired?: boolean;
  daysUntilTheoryExpiry?: number | null;
  drivingTestDateTime?: string;
  licenceCheckedAt?: string | null;
  licenceCheckedBy?: string;
  visionCheckedAt?: string | null;
  visionCheckedBy?: string;
}

function formatTestDateTime(value: string) {
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return value;
  return d.toLocaleString("en-GB", {
    day: "numeric", month: "long", year: "numeric",
    hour: "2-digit", minute: "2-digit", hour12: false,
  });
}

export default function LicencePage() {
  const [file, setFile] = useState("");
  const [message, setMessage] = useState("");
  const [pupil, setPupil] = useState<PupilRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [passDate, setPassDate] = useState("");
  const [testDateTime, setTestDateTime] = useState("");
  const [session, setSession] = useState<ClientSession | null>(null);
  const [testSlot, setTestSlot] = useState<{ window: { date: string; startTime: string; endTime: string }; available: boolean; alreadyBooked: boolean; reason?: string } | null>(null);
  const [ownCarTest, setOwnCarTest] = useState(false);
  const [editingTest, setEditingTest] = useState(false);

  // The signed-in user comes from the client session (localStorage).
  // It can change without a reload — e.g. SessionSync replacing a
  // stale record after a Google sign-in — so listen for the event
  // and re-read it, which re-runs the load below.
  useEffect(() => {
    setSession(readSession());
    const onChange = () => setSession(readSession());
    window.addEventListener(SESSION_CHANGED_EVENT, onChange);
    return () => window.removeEventListener(SESSION_CHANGED_EVENT, onChange);
  }, []);

  // The record shown is the signed-in pupil's; re-load it whenever
  // the session changes (sign-in, sign-out, Google sign-in). The
  // instructor does not use this page — licence details live on
  // each pupil's profile — so there is nothing to load for him.
  useEffect(() => {
    if (session?.role === "instructor") {
      setLoading(false);
      return;
    }
    async function load() {
      setLoading(true);
      const pupilId = session?.id || "";
      const d = await fetch(`/api/pupil${pupilId ? `?pupilId=${encodeURIComponent(pupilId)}` : ""}`).then((r) => r.json());
      if (d.pupil) {
        setPupil(d.pupil);
        setPassDate(d.pupil.theoryPassDate || "");
        setTestDateTime(d.pupil.drivingTestDateTime || "");
      } else {
        setPupil(null);
        setPassDate("");
        setTestDateTime("");
      }
      setLoading(false);
    }
    load();
  }, [session?.id, session?.role]);

  async function saveTheory() {
    const res = await fetch("/api/pupil", {
      method: "PATCH", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ pupilId: pupil?.id, theoryPassDate: passDate || null, drivingTestDateTime: testDateTime || null, ownCarTest }),
    });
    const data = await res.json();
    if (!res.ok) { setMessage(data.error || "Could not save."); return; }
    setPupil(data.pupil);
    setEditingTest(false);
    setMessage(
      data.testBooking === "booked" ? "Test date saved and your 3-hour test slot is booked — see your schedule."
      : data.testBooking === "clash" ? "Test date saved, but that time clashes with your instructor's diary so no slot was booked — please message your instructor."
      : data.testBooking === "moved" ? "Test date amended — your booked test slot has moved to the new date."
      : data.testBooking === "cancelled" ? "Test date cleared — your booked test slot has been cancelled and any hours refunded."
      : "Theory and test details saved.");
  }

  async function clearTestDate() {
    const res = await fetch("/api/pupil", {
      method: "PATCH", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ pupilId: pupil?.id, drivingTestDateTime: null }),
    });
    const data = await res.json();
    if (!res.ok) { setMessage(data.error || "Could not clear the test date."); return; }
    setPupil(data.pupil);
    setTestDateTime("");
    setEditingTest(false);
    setMessage(data.testBooking === "cancelled"
      ? "Test date cleared — your booked test slot has been cancelled and any hours refunded."
      : "Test date cleared.");
  }

  useEffect(() => {
    if (!pupil?.drivingTestDateTime || !pupil.id) { setTestSlot(null); return; }
    fetch(`/api/test-slot?pupilId=${encodeURIComponent(pupil.id)}`)
      .then((r) => r.json())
      .then((d) => setTestSlot(d.window ? d : null))
      .catch(() => setTestSlot(null));
  }, [pupil?.id, pupil?.drivingTestDateTime]);

  async function bookTestSlot() {
    const res = await fetch("/api/test-slot", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ pupilId: pupil?.id, ownCar: ownCarTest }),
    });
    const data = await res.json();
    if (!res.ok) { setMessage(data.error || "Could not book your test slot."); return; }
    setMessage("Test slot booked — see it on your schedule. A confirmation email is on its way.");
    setTestSlot((t) => (t ? { ...t, alreadyBooked: true, available: false } : t));
  }

  async function saveCheck(field: "licenceChecked" | "visionChecked", checked: boolean) {
    const res = await fetch("/api/pupil", {
      method: "PATCH", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ pupilId: pupil?.id, [field]: checked, checkedBy: "Mark" }),
    });
    const data = await res.json();
    if (!res.ok) { setMessage(data.error || "Could not save."); return; }
    setPupil(data.pupil);
    setMessage(checked ? "Checked — recorded." : "Check removed.");
  }

  const isInstructor = session?.role === "instructor";

  // The instructor has no Licence tab: each pupil's licence
  // details and checks live on their profile instead.
  if (isInstructor) {
    return (
      <div className="card">
        <h1>Licence details</h1>
        <p>Licence details live on each pupil&apos;s profile now.</p>
        <p><Link href="/pupils">Go to Pupils</Link></p>
      </div>
    );
  }

  return (
    <div>
      <div className="card">
        <h1>Licence details</h1>
        <p>Upload a photo or scan of your provisional driving licence. In production this is stored securely (e.g. Vercel Blob / S3) and only your instructor can see it — do not email licence photos.</p>
        <label>Licence photo / scan</label>
        <input type="file" accept="image/*,.pdf" onChange={(e) => setFile(e.target.files?.[0]?.name || "")} />
        {file && <p>Selected: {file}</p>}
        <button type="button" onClick={() => setMessage(file ? "Licence uploaded (demo — file is not stored yet; wire Vercel Blob / S3 in production)." : "Please choose a file first.")}>Upload licence</button>
        <h2>DVLA check code</h2>
        <p>Your instructor may ask for a DVLA check code so they can check your licence details. Get one here:</p>
        <p><a href="https://www.gov.uk/view-driving-licence" target="_blank" rel="noreferrer">Get your DVLA check code — gov.uk/view-driving-licence</a></p>
        <p className="muted">The check code is valid for 21 days. Share it only with your instructor.</p>
      </div>

      <div className="card">
        <h2>Theory test</h2>
        {loading ? <p>Loading…</p> : (
          <>
            <p>
              <label>Theory test pass date:{" "}
                <input type="date" value={passDate} onChange={(e) => setPassDate(e.target.value)} />
              </label>
            </p>
            {pupil?.theoryExpiryDate ? (
              <p>
                Theory pass expires: <strong>{pupil.theoryExpiryDate}</strong>{" "}
                {pupil.theoryExpired
                  ? <span style={{ color: "#b00020" }}>— expired, you will need to retake your theory before your practical test.</span>
                  : <span className="muted">({pupil.daysUntilTheoryExpiry} days left)</span>}
              </p>
            ) : (
              <p className="muted">Your theory pass is valid for 2 years — the expiry date will show here once you add your pass date.</p>
            )}
            <p>
              <label>Practical test date and time:{" "}
                <input
                  type="datetime-local" step={60} value={testDateTime}
                  disabled={!passDate || (Boolean(pupil?.drivingTestDateTime) && !editingTest)}
                  title={passDate ? "Pick the date and time — to the minute, e.g. 08:47" : "Add your theory pass date first"}
                  onChange={(e) => setTestDateTime(e.target.value)}
                />
              </label>
            </p>
            {!passDate && <p className="muted">Add your theory pass date first — you can only add a practical test date once you have passed your theory.</p>}
            {pupil?.drivingTestDateTime && <p>Booked test: <strong>{formatTestDateTime(pupil.drivingTestDateTime)}</strong></p>}
            <p className="muted">Saving a test date also books your 3-hour test slot (from about an hour before your test, charged as 2.5 hours) straight away, if that time is free in your instructor&apos;s diary.</p>
            <label style={{ display: "flex", alignItems: "center", gap: 6, fontWeight: "normal" }}>
              <input type="checkbox" checked={ownCarTest} onChange={(e) => setOwnCarTest(e.target.checked)} style={{ width: "auto" }} />
              Use my own car for the test
            </label>
            <button type="button" onClick={saveTheory}>{editingTest ? "Amend test date and move my booking" : "Save test date and book my test slot"}</button>{" "}
            {pupil?.drivingTestDateTime && !editingTest && (
              <button type="button" className="secondary" onClick={() => { setEditingTest(true); setMessage("Change the test date and time above, then Amend — your booked test slot will move with it."); }}>Amend test date</button>
            )}{" "}
            {pupil?.drivingTestDateTime && (
              <button type="button" className="secondary" onClick={clearTestDate}>Clear test date</button>
            )}
          </>
        )}
      </div>

      {pupil?.drivingTestDateTime && (
        <div className="card">
          <h2>Your test slot</h2>
          <p>
            Your instructor blocks <strong>3 hours</strong> from about an hour before your test
            (warm-up lesson, drive there, test, drive back), charged as <strong>2.5 hours</strong>.
            Saving your test date books this automatically when the time is free.
          </p>
          {testSlot ? (
            testSlot.alreadyBooked ? (
              <p>Your test slot is booked: <strong>{testSlot.window.date} {testSlot.window.startTime}–{testSlot.window.endTime}</strong>. See it on your schedule.</p>
            ) : testSlot.available ? (
              <>
                <p>That time is free in your instructor&apos;s diary: <strong>{testSlot.window.date} {testSlot.window.startTime}–{testSlot.window.endTime}</strong>.</p>
                <label style={{ display: "flex", alignItems: "center", gap: 6, fontWeight: "normal" }}>
                  <input type="checkbox" checked={ownCarTest} onChange={(e) => setOwnCarTest(e.target.checked)} style={{ width: "auto" }} />
                  Use my own car for the test
                </label>
                <p><button type="button" onClick={bookTestSlot}>Book my test slot</button></p>
              </>
            ) : (
              <p style={{ color: "#b00020" }}>
                That test time clashes with your instructor&apos;s diary{testSlot.reason ? ` (${testSlot.reason})` : ""}.
                Please message your instructor as soon as possible — you may need to move your test.
              </p>
            )
          ) : (
            <p className="muted">Checking your instructor&apos;s diary…</p>
          )}
        </div>
      )}

      <div className="card">
        <h2>Instructor checks</h2>
        <p className="muted">For your instructor (Mark) only — tick these once he has physically checked you in person.</p>
        {loading ? <p>Loading…</p> : (
          <>
            <p>
              <label>
                <input
                  type="checkbox" checked={!!pupil?.licenceCheckedAt} disabled={!isInstructor}
                  onChange={(e) => saveCheck("licenceChecked", e.target.checked)}
                />{" "}
                I have physically checked this pupil&apos;s licence details
              </label>
              {pupil?.licenceCheckedAt && <span className="muted"> — checked by {pupil.licenceCheckedBy} on {new Date(pupil.licenceCheckedAt).toLocaleDateString("en-GB")}</span>}
              {!pupil?.licenceCheckedAt && <span className="muted"> — not yet checked</span>}
            </p>
            <p>
              <label>
                <input
                  type="checkbox" checked={!!pupil?.visionCheckedAt} disabled={!isInstructor}
                  onChange={(e) => saveCheck("visionChecked", e.target.checked)}
                />{" "}
                I have physically checked this pupil&apos;s vision (can read a number plate at 20 metres)
              </label>
              {pupil?.visionCheckedAt && <span className="muted"> — checked by {pupil.visionCheckedBy} on {new Date(pupil.visionCheckedAt).toLocaleDateString("en-GB")}</span>}
              {!pupil?.visionCheckedAt && <span className="muted"> — not yet checked</span>}
            </p>
            {!isInstructor && <p className="muted">Only your instructor can tick these boxes.</p>}
          </>
        )}
      </div>

      {message && <p>{message}</p>}
    </div>
  );
}
