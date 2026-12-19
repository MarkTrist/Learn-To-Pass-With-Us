"use client";

import { useEffect, useState } from "react";
import { readSession, SESSION_CHANGED_EVENT } from "../lib/client-session";

/**
 * "Enable notifications" control (Dec 2026), shown on Schedule
 * where lessons live. Registers the service worker, asks for
 * notification permission, and stores the push subscription
 * against the signed-in user. States: unsupported (incl. iPhone
 * Safari not added to home screen), not configured yet (no VAPID
 * keys), denied, enabled (with turn-off), ready.
 */

function urlBase64ToUint8Array(base64: string): Uint8Array {
  const padding = "=".repeat((4 - (base64.length % 4)) % 4);
  const raw = atob((base64 + padding).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

type State = "loading" | "unsupported" | "not-configured" | "denied" | "enabled" | "ready" | "busy";

export default function NotificationsButton() {
  const [state, setState] = useState<State>("loading");
  const [userId, setUserId] = useState<string | null>(null);
  const [message, setMessage] = useState("");

  useEffect(() => {
    const sync = () => setUserId(readSession()?.id || null);
    sync();
    window.addEventListener(SESSION_CHANGED_EVENT, sync);
    return () => window.removeEventListener(SESSION_CHANGED_EVENT, sync);
  }, []);

  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    (async () => {
      if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) {
        if (!cancelled) setState("unsupported");
        return;
      }
      const res = await fetch(`/api/push/subscribe?userId=${encodeURIComponent(userId)}`).catch(() => null);
      const data = res && res.ok ? await res.json().catch(() => ({})) : {};
      if (cancelled) return;
      if (!data.configured) { setState("not-configured"); return; }
      if (Notification.permission === "denied") { setState("denied"); return; }
      const reg = await navigator.serviceWorker.getRegistration().catch(() => undefined);
      const sub = reg ? await reg.pushManager.getSubscription().catch(() => null) : null;
      if (sub && Notification.permission === "granted" && !data.subscribed) {
        // This device is subscribed, but the subscription is stored
        // against a different account (e.g. Mark's pupil account
        // instead of instructor on the same phone) — that account
        // gets the pushes and this one silently gets none. Re-point
        // it at the signed-in user.
        const saved = await fetch("/api/push/subscribe", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ userId, subscription: sub.toJSON() }),
        }).catch(() => null);
        if (!cancelled) setState(saved && saved.ok ? "enabled" : "ready");
        return;
      }
      if (!cancelled) setState(sub && data.subscribed ? "enabled" : "ready");
    })();
    return () => { cancelled = true; };
  }, [userId]);

  if (!userId || state === "loading") return null;

  async function enable() {
    setState("busy"); setMessage("");
    try {
      const permission = await Notification.requestPermission();
      if (permission !== "granted") { setState("denied"); return; }
      const reg = await navigator.serviceWorker.register("/sw.js");
      await navigator.serviceWorker.ready;
      const key = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
      if (!key) { setState("not-configured"); return; }
      const sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(key) as BufferSource,
      });
      const res = await fetch("/api/push/subscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId, subscription: sub.toJSON() }),
      });
      if (!res.ok) throw new Error("Could not save subscription");
      setState("enabled");
      setMessage("Notifications on — you'll get a ping for bookings, changes and reminders.");
    } catch {
      setState("ready");
      setMessage("Could not turn notifications on. On iPhone, add this site to your home screen first, then try again.");
    }
  }

  async function sendTest() {
    setMessage("Sending a test notification…");
    try {
      const res = await fetch("/api/push/test", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId }),
      });
      const data = res.ok ? await res.json().catch(() => ({})) : {};
      if (!res.ok) setMessage(`Test failed (server said ${res.status}). Try again in a moment.`);
      else if (!data.configured) setMessage("Push isn't configured on the server yet.");
      else if (data.error) setMessage(`Push setup problem on the server: ${data.error}`);
      else if (!data.subscriptions) setMessage("No device is registered for this account — turn notifications off and on again.");
      else if (data.sent > 0) setMessage(`Test sent to ${data.sent} device${data.sent === 1 ? "" : "s"} — it should appear in a few seconds.`);
      else setMessage(`The push service refused it (status ${(data.statuses || []).join(", ") || "unknown"}). Turn notifications off and on again, then retest.`);
    } catch {
      setMessage("Could not send a test notification.");
    }
  }

  async function disable() {
    setState("busy"); setMessage("");
    try {
      const reg = await navigator.serviceWorker.getRegistration();
      const sub = reg ? await reg.pushManager.getSubscription() : null;
      if (sub) {
        await fetch("/api/push/subscribe", {
          method: "DELETE",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ userId, endpoint: sub.endpoint }),
        }).catch(() => undefined);
        await sub.unsubscribe().catch(() => false);
      }
      setState("ready");
      setMessage("Notifications off on this device. Emails still come as normal.");
    } catch {
      setState("enabled");
    }
  }

  return (
    <div className="card" style={{ padding: 14 }}>
      <strong>Notifications</strong>
      {state === "unsupported" && (
        <p className="muted" style={{ margin: "6px 0 0" }}>
          This browser can&apos;t do notifications. On iPhone, add Learn To Pass With Us to your
          home screen (Share → Add to Home Screen), open it from there, and this option will appear.
          Emails still cover everything.
        </p>
      )}
      {state === "not-configured" && (
        <p className="muted" style={{ margin: "6px 0 0" }}>
          Notifications aren&apos;t switched on yet — emails still cover bookings, changes and reminders.
        </p>
      )}
      {state === "denied" && (
        <p className="muted" style={{ margin: "6px 0 0" }}>
          Notifications are blocked for this site in your browser settings. Allow them there, then
          reload this page. Emails still cover everything meanwhile.
        </p>
      )}
      {(state === "ready" || state === "busy") && (
        <>
          <p className="muted" style={{ margin: "6px 0" }}>
            Get a ping on this device for bookings, cancellations, changes and lesson reminders —
            and be first to hear when a slot opens up.
          </p>
          <button type="button" onClick={enable} disabled={state === "busy"}>
            {state === "busy" ? "Turning on…" : "Enable notifications"}
          </button>
        </>
      )}
      {state === "enabled" && (
        <>
          <p className="muted" style={{ margin: "6px 0" }}>Notifications are on for this device.</p>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <button type="button" onClick={sendTest}>Send test notification</button>
            <button type="button" className="secondary" onClick={disable}>Turn off notifications</button>
          </div>
        </>
      )}
      {message && <p style={{ margin: "8px 0 0" }}>{message}</p>}
    </div>
  );
}
