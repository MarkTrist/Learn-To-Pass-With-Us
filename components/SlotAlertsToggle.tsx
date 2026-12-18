"use client";

import { useEffect, useState } from "react";
import { readSession, SESSION_CHANGED_EVENT } from "../lib/client-session";

/**
 * "Alert me when slots open up" opt-in (Dec 2026) — the selling
 * point for notifications: opted-in pupils are first to hear when
 * a cancellation or newly freed time opens a slot, first come
 * first served. Shown on Schedule next to the notifications
 * button and in Settings. Pupils only. Push only (no email — it
 * would arrive too late), so the wording says notifications must
 * be on; max 3 alerts a day, set server-side in lib/slot-alerts.ts.
 */
export default function SlotAlertsToggle() {
  const [userId, setUserId] = useState<string | null>(null);
  const [on, setOn] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    const sync = () => {
      const s = readSession();
      setUserId(s?.role === "pupil" ? s.id || null : null);
    };
    sync();
    window.addEventListener(SESSION_CHANGED_EVENT, sync);
    return () => window.removeEventListener(SESSION_CHANGED_EVENT, sync);
  }, []);

  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    fetch(`/api/slot-alerts?userId=${encodeURIComponent(userId)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => { if (!cancelled && d) setOn(Boolean(d.slotAlerts)); })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [userId]);

  if (!userId || on === null) return null;

  async function toggle(next: boolean) {
    setBusy(true); setMessage("");
    try {
      const res = await fetch("/api/slot-alerts", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId, slotAlerts: next }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Could not save.");
      setOn(Boolean(data.slotAlerts));
      setMessage(next
        ? "Slot alerts on — you'll be first to hear when a slot opens. Make sure notifications are enabled on this device."
        : "Slot alerts off. You'll still get notifications about your own lessons.");
    } catch {
      setMessage("Could not save that — please try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="card" style={{ padding: 14 }}>
      <strong>Alert me when slots open up</strong>
      <p className="muted" style={{ margin: "6px 0" }}>
        Be first to hear when a slot opens — if a lesson is cancelled or moved, or new time frees up,
        we&apos;ll ping you straight away so you can grab it. First come, first served.
        Slot alerts are notification-only (no email — it would arrive too late), so
        notifications must be turned on for this device. At most 3 alerts a day.
      </p>
      <label style={{ display: "flex", alignItems: "center", gap: 8, cursor: "pointer" }}>
        <input
          type="checkbox"
          checked={on}
          disabled={busy}
          onChange={(e) => toggle(e.target.checked)}
        />
        {on ? "Slot alerts are on" : "Turn on slot alerts"}
      </label>
      {message && <p style={{ margin: "8px 0 0" }}>{message}</p>}
    </div>
  );
}
