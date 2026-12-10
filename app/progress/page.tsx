"use client";

import { useEffect, useState } from "react";
import ProgressClient, { type ProgressSectionView } from "../../components/ProgressClient";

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
 * The data now loads client-side from GET /api/progress, the same
 * way the dashboard loads lessons. The page used to read Postgres
 * directly in a server component, and live that read risked the
 * same staleness the schedule page showed (new bookings never
 * appeared there, while the API route returned fresh data). The
 * display and editing behaviour are unchanged: ProgressClient
 * still renders the sections, instructors can tap a dot to set
 * a level (PATCH /api/progress), pupils see it read-only. If the
 * database is not reachable, the page shows a clear message
 * instead of failing.
 */
export default function ProgressPage() {
  const [pupilName, setPupilName] = useState("Demo Pupil");
  const [sections, setSections] = useState<ProgressSectionView[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);

  useEffect(() => {
    fetch("/api/progress")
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
  }, []);

  if (loading) {
    return (
      <div>
        <div className="progress-header">
          <h1>{pupilName}</h1>
          <p>Progress — updated by your instructor after each lesson.</p>
        </div>
        <p className="card">Loading progress…</p>
      </div>
    );
  }

  return <ProgressClient pupilName={pupilName} sections={sections} loadError={loadError} />;
}
