"use client";

import { useEffect, useState } from "react";
import type { Message } from "../../lib/types";
import {
  readSession,
  SESSION_CHANGED_EVENT,
  type ClientSession,
} from "../../lib/client-session";

export default function MessagesPage() {
  const [thread, setThread] = useState<Message[]>([]);
  const [body, setBody] = useState("");
  const [message, setMessage] = useState("");
  const [session, setSession] = useState<ClientSession | null>(null);
  const [pupils, setPupils] = useState<{ id: string; name: string }[]>([]);
  const [pupilId, setPupilId] = useState("");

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
  // which lists every pupil).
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
    if (!pupilId || !session) return;
    const q = `?pupilId=${encodeURIComponent(pupilId)}&role=${encodeURIComponent(session.role || "")}`;
    fetch(`/api/messages${q}`).then((r) => r.json()).then((d) => setThread(d.messages || []));
  }, [pupilId, session?.id, session?.role]);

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
    if (res.ok) { setThread(data.messages || []); setBody(""); }
    else setMessage(data.error || "Could not send.");
  }

  return (
    <div>
      <h1>Messages</h1>
      <p className="muted">Messages between you and your instructor. Only the pupil and their instructor can see the thread.</p>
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
      <div className="card">
        {thread.length === 0 && <p>No messages yet.</p>}
        {thread.map((m) => (<p key={m.id}><strong>{m.fromName}:</strong> {m.body}</p>))}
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
