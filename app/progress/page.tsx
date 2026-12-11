"use client";

import { useEffect, useState } from "react";
import ProgressClient, { type ProgressSectionView } from "../../components/ProgressClient";
import {
  readSession,
  SESSION_CHANGED_EVENT,
  type ClientSession,
} from "../../lib/client-session";

// Progress changes after lessons, so render fresh on each request
// instead of being prerendered once at build time.
export const dynamic = "force-dynamic";

/**
 * Pupil progress page — rebuilt to match Mark's screenshots
 * (Nov 2026, pupil "Chloe Trist" in his old app): bright blue
 * header with the pupil's name, five sections (Basic Skills,
 * Junctions, Manoeuvres, Road Use, Other), each with a pale header
 * bar showing the section name, a percentage and a circular ring,
 * and a five-dot slider per topic (grey = not reached, orange =
 * in progress with a yellow dot on the current level, green =
 * Independent).
 *
 * The data loads client-side from GET /api/progress, the same
 * way the dashboard loads lessons. Pupils see their own progress;
 * the instructor picks which pupil to view (from the pupil list)
 * and can tap a dot to set a level. There is no default pupil any
 * more — the demo pupil the old code fell back to is gone.
 */
export default function ProgressPage() {
  const [session, setSession] = useState<ClientSession | null>(null);
  const [pupilId, setPupilId] = useState("");
  const [pupilName, setPupilName] = useState("");
  const [pupils, setPupils] = useState<{ id: string; name: string }[]>([]);
  const [sections, setSections] = useState<ProgressSectionView[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);

  // The signed-in user comes from the client session (localStorage).
  // It can change without a reload — e.g. SessionSync replacing a
  // stale record after a Google sign-in — so listen for the event
  // and re-read it, which re-derives the pupil below.
  useEffect(() => {
    setSession(readSession());
    const onChange = () => setSession(readSession());
    window.addEventListener(SESSION_CHANGED_EVENT, onChange);
    return () => window.removeEventListener(SESSION_CHANGED_EVENT, onChange);
  }, []);

  // Pupils always see their own progress; signing out clears it.
  // (The instructor's pupil comes from the picker effect below.)
  useEffect(() => {
    if (session?.role === "pupil" && session?.id) setPupilId(session.id);
    else if (!session) setPupilId("");
  }, [session?.id, session?.role]);

  // Instructors pick a pupil from the list (from /api/pricing,
  // which lists every pupil). Pupils always see their own.
  useEffect(() => {
    if (session?.role !== "instructor") return;
    fetch("/api/pricing")
      .then((r) => r.json())
      .then((d) => {
        const list = (d.pupils || []).map((p: { id: string; name: string }) => ({ id: p.id, name: p.name }));
        setPupils(list);
        if (list.length > 0) setPupilId(list[0].id);
      })
      .catch(() => {});
  }, [session?.role]);

  useEffect(() => {
    if (!pupilId) { setLoading(false); return; }
    setLoading(true);
    setLoadError(false);
    fetch(`/api/progress?pupilId=${encodeURIComponent(pupilId)}`)
      .then((r) => {
        if (!r.ok) throw new Error("Could not load progress.");
        return r.json();
      })
      .then((d) => {
        if (d.pupil?.name) setPupilName(d.pupil.name);
        setSections(d.sections || []);
      })
      .catch(() => setLoadError(true))
      .finally(() => setLoading(false));
  }, [pupilId]);

  if (loading) {
    return (
      <div>
        <div className="progress-header">
          <h1>{pupilName || "Progress"}</h1>
          <p>Progress — updated by your instructor after each lesson.</p>
        </div>
        <p className="card">Loading progress…</p>
      </div>
    );
  }

  if (!pupilId) {
    return (
      <div>
        <h1>Progress</h1>
        <p className="card">Please log in as a pupil to see your progress, or as the instructor to pick a pupil.</p>
      </div>
    );
  }

  return (
    <div>
      {session?.role === "instructor" && pupils.length > 0 && (
        <p className="card">
          <label>Pupil{" "}
            <select value={pupilId} onChange={(e) => setPupilId(e.target.value)}>
              {pupils.map((p) => (
                <option key={p.id} value={p.id}>{p.name}</option>
              ))}
            </select>
          </label>
        </p>
      )}
      <ProgressClient
        pupilId={pupilId}
        instructorId={session?.role === "instructor" ? session.id : undefined}
        pupilName={pupilName}
        sections={sections}
        loadError={loadError}
      />
    </div>
  );
}
