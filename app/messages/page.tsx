"use client";

import { useEffect, useState } from "react";
import type { Message } from "../../lib/types";

export default function MessagesPage() {
  const [thread, setThread] = useState<Message[]>([]);
  const [body, setBody] = useState("");
  const [message, setMessage] = useState("");
  const [session, setSession] = useState<{ id?: string; role?: string } | null>(null);
  const [pupils, setPupils] = useState<{ id: string; name: string }[]>([]);
  const [pupilId, setPupilId] = useState("");

  useEffect(() => {
    let s: { id?: string; role?: string } | null = null;
    try {
      const parsed = JSON.parse(localStorage.getItem("ltpwu-demo-session") || "null");
      if (parsed && typeof parsed === "object") s = parsed;
    } catch {
      // No demo session.
    }
    setSession(s);
    if (s?.role === "pupil" && s?.id) setPupilId(s.id);
    if (s?.role === "instructor") {
      fetch("/api/pricing")
        .then((r) => r.json())
        .then((d) => {
          const list = (d.pupils || []).map((p: { id: string; name: string }) => ({ id: p.id, name: p.name }));
          setPupils(list);
          if (list.length > 0) setPupilId(list[0].id);
        })
        .catch(() => {});
    }
  }, []);

  useEffect(() => {
    if (!pupilId || !session) return;
    const q = `?pupilId=${encodeURIComponent(pupilId)}&role=${encodeURIComponent(session.role || "")}`;
    fetch(`/api/messages${q}`).then((r) => r.json()).then((d) => setThread(d.messages || []));
  }, [pupilId, session]);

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
