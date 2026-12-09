"use client";

import { useEffect, useState } from "react";
import type { Message } from "../../lib/types";

export default function MessagesPage() {
  const [thread, setThread] = useState<Message[]>([]);
  const [body, setBody] = useState("");
  const [message, setMessage] = useState("");

  useEffect(() => { fetch("/api/messages").then((r) => r.json()).then((d) => setThread(d.messages || [])); }, []);

  async function send(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch("/api/messages", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ body }) });
    const data = await res.json();
    if (res.ok) { setThread(data.messages || []); setBody(""); }
    else setMessage(data.error || "Could not send.");
  }

  return (
    <div>
      <h1>Messages</h1>
      <p className="muted">Messages between you and your instructor. In production these are stored in the database and only the pupil and their instructor can see the thread.</p>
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
