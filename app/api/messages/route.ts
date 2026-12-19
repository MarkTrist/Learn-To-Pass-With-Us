import { NextResponse } from "next/server";
import {
  addMessage,
  getMessages,
  getThreadMessages,
  getUnreadMessageCounts,
  getUserById,
  markThreadRead,
} from "../../../lib/data";

/**
 * GET /api/messages?pupilId=…&role=… — the message thread between
 * one pupil and the instructor. Pupils see only their own thread;
 * the instructor sees all threads (or one pupil's, with pupilId).
 * Opening a thread marks the other party's messages as read
 * (read_at) — that is what clears the unread badge and turns the
 * sender's ticks to ✓✓ Read. The response carries newlyReadIds
 * (messages that were unread until this open, for highlighting)
 * and the viewer's remaining unread counts for the menu badge.
 * A GET with no pupilId returns every message and marks nothing:
 * it is not anyone opening a specific thread.
 *
 * POST /api/messages — send a message. Body: { body, fromId, toId? }
 * fromId must be a real user; the name comes from their record, not
 * the request. A pupil's messages go to the instructor; the
 * instructor's go to the pupil named in toId. Replying from a
 * thread also marks the other party's messages read. New messages
 * start unread (read_at NULL).
 */
export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const pupilId = searchParams.get("pupilId") || undefined;
  const role = searchParams.get("role") || undefined;
  if (pupilId) {
    const threadId = `${pupilId}__instructor-1`;
    // Who is opening the thread: the pupil themselves, or the
    // instructor looking at that pupil's thread.
    const viewerId = role === "pupil" ? pupilId : "instructor-1";
    const newlyReadIds = await markThreadRead(threadId, viewerId);
    const [messages, unread] = await Promise.all([
      getThreadMessages(threadId),
      getUnreadMessageCounts(viewerId),
    ]);
    return NextResponse.json({ messages, newlyReadIds, unread });
  }
  const messages = await getMessages();
  return NextResponse.json({ messages });
}

export async function POST(req: Request) {
  const { body, fromId, toId } = await req.json().catch(() => ({})) as {
    body?: unknown; fromId?: string; toId?: string;
  };
  if (!body || typeof body !== "string") {
    return NextResponse.json({ error: "Message text is required." }, { status: 400 });
  }
  const from = fromId ? await getUserById(fromId) : undefined;
  if (!from) {
    return NextResponse.json({ error: "Please log in to send a message." }, { status: 401 });
  }
  let pupilId: string;
  let toUserId: string;
  if (from.role === "pupil") {
    pupilId = from.id;
    toUserId = "instructor-1";
  } else if (from.role === "instructor") {
    const pupil = toId ? await getUserById(toId) : undefined;
    if (!pupil || pupil.role !== "pupil") {
      return NextResponse.json({ error: "Choose a pupil to message." }, { status: 400 });
    }
    pupilId = pupil.id;
    toUserId = pupil.id;
  } else {
    return NextResponse.json({ error: "Please log in to send a message." }, { status: 401 });
  }
  const threadId = `${pupilId}__instructor-1`;
  // Replying means the sender is looking at the thread, so
  // anything the other party sent counts as read by them.
  await markThreadRead(threadId, from.id);
  await addMessage({
    id: `msg-${Date.now()}`,
    threadId,
    fromId: from.id,
    fromName: from.name,
    toId: toUserId,
    body,
    createdAt: new Date().toISOString(),
    readAt: null,
  });
  const [messages, unread] = await Promise.all([
    getThreadMessages(threadId),
    getUnreadMessageCounts(from.id),
  ]);
  return NextResponse.json({ messages, unread }, { status: 201 });
}
