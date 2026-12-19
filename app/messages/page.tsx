"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { Message } from "../../lib/types";
import {
  MESSAGES_READ_EVENT,
  readSession,
  SESSION_CHANGED_EVENT,
  type ClientSession,
} from "../../lib/client-session";

function formatWhen(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleString("en-GB", {
    timeZone: "Europe/London",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export default function MessagesPage() {
  const [thread, setThread] = useState<Message[]>([]);
  const [body, setBody] = useState("");
  const [message, setMessage] = useState("");
  const [session, setSession] = useState<ClientSession | null>(null);
  const [pupils, setPupils] = useState<{ id: string; name: string }[]>([]);
  const [pupilId, setPupilId] = useState("");
  // Unread counts per pupil (instructor picker); a pupil only has
  // their own thread, so they never see the picker.
  const [unreadByPupil, setUnreadByPupil] = useState<Record<string, number>>({});
  // Messages that were unread when this thread was opened — shown
  // highlighted with a "New" label so they are easy to spot.
  const [newIds, setNewIds] = useState<Set<string>>(new Set());
  const pupilIdRef = useRef("");
  pupilIdRef.current = pupilId;

  // The signed-in user comes from the client session (localStorage).
  // It can change without a reload — e.g. SessionSync replacing a
  // stale record after a Google sign-in — so listen for the event
  // and re-read it, which re-derives the thread below.
  useEffect(() => {
    setSession(readSession());
    const onChange = () => setSession(readSession());
    window.addEventListener(SESSION_CHANGED_EVENT, onChange);
    return () => window.removeEventListener(SESSION_CHANGED_EVENT, onChange);
  }, []);

  // Pupils always message on their own thread; signing out clears it.
  // (The instructor's pupil comes from the picker effect below.)
  useEffect(() => {
    if (session?.role === "pupil" && session?.id) setPupilId(session.id);
    else if (!session) setPupilId("");
  }, [session?.id, session?.role]);

  // Instructors pick a pupil from the list (from /api/pricing,
  // which lists every pupil), with unread counts per pupil. The
  // thread that opens first is the first pupil with unread
  // messages, so Mark lands straight on what needs a reply.
  useEffect(() => {
    if (session?.role !== "instructor" || !session?.id) return;
    Promise.all([
      fetch("/api/pricing").then((r) => r.json()).catch(() => ({})),
      fetch(`/api/messages/unread?userId=${encodeURIComponent(session.id)}`)
        .then((r) => r.json())
        .catch(() => ({})),
    ]).then(([pricing, unread]) => {
      const list = (pricing.pupils || []).map(
        (p: { id: string; name: string }) => ({ id: p.id, name: p.name }),
      );
      const byPupil: Record<string, number> = unread.byPupil || {};
      setPupils(list);
      setUnreadByPupil(byPupil);
      if (list.length > 0) {
        const firstUnread = list.find((p: { id: string }) => (byPupil[p.id] || 0) > 0);
        setPupilId((current) => current || (firstUnread || list[0]).id);
      }
    });
  }, [session?.id, session?.role]);

  // Opening a thread marks the other party's messages read on the
  // server; the response says which were new and what unread
  // counts remain, and the header badge is told to refresh.
  const loadThread = useCallback(async () => {
    if (!pupilId || !session) return;
    const q = `?pupilId=${encodeURIComponent(pupilId)}&role=${encodeURIComponent(session.role || "")}`;
    try {
      const d = await fetch(`/api/messages${q}`).then((r) => r.json());
      if (pupilIdRef.current !== pupilId) return; // switched pupil mid-load
      setThread(d.messages || []);
      if (Array.isArray(d.newlyReadIds) && d.newlyReadIds.length > 0) {
        setNewIds((prev) => new Set([...prev, ...d.newlyReadIds]));
      }
      if (d.unread?.byPupil) setUnreadByPupil(d.unread.byPupil);
      window.dispatchEvent(new Event(MESSAGES_READ_EVENT));
    } catch {
      // Leave the thread as it is; the next refresh retries.
    }
  }, [pupilId, session?.id, session?.role]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    setNewIds(new Set());
    loadThread();
  }, [loadThread]);

  // While the page is open, pick up new messages (and the other
  // party reading yours, so ticks update) every 30 seconds and
  // whenever the tab regains focus.
  useEffect(() => {
    if (!pupilId || !session) return;
    const timer = window.setInterval(loadThread, 30_000);
    window.addEventListener("focus", loadThread);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", loadThread);
    };
  }, [loadThread, pupilId, session?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  async function send(e: React.FormEvent) {
    e.preventDefault();
    if (!session?.id) {
      setMessage("Please log in to send a message.");
      return;
    }
    const res = await fetch("/api/messages", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ body, fromId: session.id, toId: session.role === "instructor" ? pupilId : undefined }),
    });
    const data = await res.json();
    if (res.ok) {
      setThread(data.messages || []);
      if (data.unread?.byPupil) setUnreadByPupil(data.unread.byPupil);
      setBody("");
      window.dispatchEvent(new Event(MESSAGES_READ_EVENT));
    } else setMessage(data.error || "Could not send.");
  }

  const totalUnread = Object.values(unreadByPupil).reduce((a, b) => a + b, 0);

  return (
    <div>
      <h1>Messages</h1>
      <p className="muted">Messages between you and your instructor. Only the pupil and their instructor can see the thread.</p>
      {session?.role === "instructor" && pupils.length > 0 && (
        <p className="card">
          <label>Pupil{" "}
            <select value={pupilId} onChange={(e) => setPupilId(e.target.value)}>
              {pupils.map((p) => {
                const n = unreadByPupil[p.id] || 0;
                return (
                  <option key={p.id} value={p.id}>
                    {p.name}{n > 0 ? ` (${n} unread)` : ""}
                  </option>
                );
              })}
            </select>
          </label>
          {totalUnread > 0 && (
            <span className="muted"> {totalUnread} unread in total</span>
          )}
        </p>
      )}
      <div className="card">
        {thread.length === 0 && <p>No messages yet.</p>}
        {thread.map((m) => {
          const mine = session?.id ? m.fromId === session.id : false;
          const isNew = newIds.has(m.id);
          return (
            <p key={m.id} className={`msg${isNew ? " msg-new" : ""}`}>
              <strong>{m.fromName}:</strong> {m.body}
              {isNew && <span className="msg-new-label">New</span>}
              <span className="msg-meta">
                {formatWhen(m.createdAt)}
                {mine && (
                  m.readAt ? (
                    <span className="msg-read" title={`Read ${formatWhen(m.readAt)}`}> · ✓✓ Read</span>
                  ) : (
                    <span title="Not read yet"> · ✓ Sent</span>
                  )
                )}
              </span>
            </p>
          );
        })}
      </div>
      <form onSubmit={send} className="card">
        <label>Send a message</label>
        <textarea value={body} onChange={(e) => setBody(e.target.value)} required rows={3} />
        <button type="submit">Send</button>
        {message && <p>{message}</p>}
      </form>
    </div>
  );
}
