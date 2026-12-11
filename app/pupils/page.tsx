"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  readSession,
  SESSION_CHANGED_EVENT,
  type ClientSession,
} from "../../lib/client-session";
import type { PupilStats } from "../../lib/pupil-stats";

interface PupilRow {
  id: string;
  name: string;
  email: string;
  homeAddress: string | null;
  createdAt: string;
  archivedAt: string | null;
  stats: PupilStats;
  lessonCount: number;
}

function formatHours(minutes: number): string {
  const hours = minutes / 60;
  const shown = Number.isInteger(hours) ? String(hours) : hours.toFixed(1);
  return `${shown} hour${hours === 1 ? "" : "s"}`;
}

function formatDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });
}

/**
 * Pupils page — instructor only. Lists every pupil who has signed
 * up, with their lesson totals (hours booked, hours done, cost
 * coming up, total paid — all from the stored lesson prices, so
 * they stay right once lessons stop being free). The instructor
 * can archive a pupil (hides them from this list, pricing and
 * other views; unarchive brings them back) or delete them.
 */
export default function PupilsPage() {
  const [session, setSession] = useState<ClientSession | null>(null);
  const [pupils, setPupils] = useState<PupilRow[]>([]);
  const [showArchived, setShowArchived] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    setSession(readSession());
    const onChange = () => setSession(readSession());
    window.addEventListener(SESSION_CHANGED_EVENT, onChange);
    return () => window.removeEventListener(SESSION_CHANGED_EVENT, onChange);
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(false);
    try {
      const res = await fetch(`/api/pupils${showArchived ? "?archived=1" : ""}`);
      if (!res.ok) throw new Error("Could not load pupils.");
      const data = await res.json();
      setPupils(data.pupils || []);
    } catch {
      setLoadError(true);
    } finally {
      setLoading(false);
    }
  }, [showArchived]);

  useEffect(() => {
    if (session?.role === "instructor") load();
    else setLoading(false);
  }, [session?.role, load]);

  async function setArchived(pupil: PupilRow, archived: boolean) {
    setMessage("");
    const res = await fetch("/api/pupils", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ pupilId: pupil.id, archived }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      setMessage(data.error || "Could not update that pupil.");
      return;
    }
    setMessage(archived ? `${pupil.name} archived.` : `${pupil.name} unarchived.`);
    load();
  }

  async function deletePupil(pupil: PupilRow) {
    if (
      !confirm(
        `Delete ${pupil.name} (${pupil.email})? This removes their profile and lessons and cannot be undone.`,
      )
    ) {
      return;
    }
    setMessage("");
    const res = await fetch("/api/account", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ userId: pupil.id }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      setMessage(data.error || "Could not delete that pupil.");
      return;
    }
    setMessage(`${pupil.name} deleted.`);
    load();
  }

  if (session?.role !== "instructor") {
    return (
      <div>
        <h1>Pupils</h1>
        <p className="card">This page is for the instructor.</p>
      </div>
    );
  }

  return (
    <div>
      <h1>Pupils</h1>
      <p className="muted">
        Everyone who has signed up as a pupil. Open a pupil&apos;s profile for their progress,
        licence checks, pricing and hours. Archive a pupil to hide them from this list and
        from pricing — unarchive to bring them back. Deleting removes their profile and lessons
        and cannot be undone.
      </p>
      <p>
        <label>
          <input
            type="checkbox"
            checked={showArchived}
            onChange={(e) => setShowArchived(e.target.checked)}
          />{" "}
          Show archived
        </label>
      </p>
      {message && <p>{message}</p>}
      {loading && <p className="card">Loading pupils…</p>}
      {!loading && loadError && (
        <p className="card">
          Pupils could not be loaded right now — the database is not reachable. Please try again
          in a moment.
        </p>
      )}
      {!loading && !loadError && pupils.length === 0 && (
        <p className="card">
          {showArchived ? "No archived pupils." : "No pupils have signed up yet."}
        </p>
      )}
      {!loading &&
        !loadError &&
        pupils.map((pupil) => (
          <div key={pupil.id} className="card">
            <h2><Link href={`/pupils/${pupil.id}`}>{pupil.name}</Link></h2>
            <p>
              {pupil.email}
              {pupil.homeAddress ? ` · ${pupil.homeAddress}` : ""}
            </p>
            <p className="muted">
              Signed up {formatDate(pupil.createdAt)} · {pupil.lessonCount}{" "}
              {pupil.lessonCount === 1 ? "lesson" : "lessons"}
              {pupil.archivedAt ? ` · Archived ${formatDate(pupil.archivedAt)}` : ""}
            </p>
            <p>
              Hours booked: {formatHours(pupil.stats.bookedMinutes)} · Hours done:{" "}
              {formatHours(pupil.stats.doneMinutes)}
              {pupil.stats.hoursStillToTakeMinutes > 0
                ? ` · Hours still to take: ${formatHours(pupil.stats.hoursStillToTakeMinutes)}`
                : ""}{" "}
              · Cost coming up: £{pupil.stats.upcomingCostGbp} · Total paid: £
              {pupil.stats.paidTotalGbp}
            </p>
            <p>
              <Link href={`/pupils/${pupil.id}`}>View profile</Link> ·{" "}
              <Link href="/messages">Messages</Link>
            </p>
            <p style={{ marginTop: 12 }}>
              <button
                type="button"
                className="secondary"
                onClick={() => setArchived(pupil, !pupil.archivedAt)}
              >
                {pupil.archivedAt ? "Unarchive" : "Archive"}
              </button>{" "}
              <button type="button" className="danger" onClick={() => deletePupil(pupil)}>
                Delete
              </button>
            </p>
          </div>
        ))}
    </div>
  );
}
