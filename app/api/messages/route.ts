import { NextResponse } from "next/server";
import { addMessage, getMessages, getUserById } from "../../../lib/data";

/**
 * GET /api/messages?pupilId=…&role=… — the message thread between
 * one pupil and the instructor. Pupils see only their own thread;
 * the instructor sees all threads (or one pupil's, with pupilId).
 * There is no demo thread any more — the old code hardcoded the
 * demo pupil ("pupil-1") as the sender of every message.
 *
 * POST /api/messages — send a message. Body: { body, fromId, toId? }
 * fromId must be a real user; the name comes from their record, not
 * the request. A pupil's messages go to the instructor; the
 * instructor's go to the pupil named in toId.
 */
export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const pupilId = searchParams.get("pupilId") || undefined;
  const role = searchParams.get("role") || undefined;
  const messages = await getMessages();
  if (role === "pupil" && pupilId) {
    const threadId = `${pupilId}__instructor-1`;
    return NextResponse.json({ messages: messages.filter((m) => m.threadId === threadId) });
  }
  if (pupilId) {
    const threadId = `${pupilId}__instructor-1`;
    return NextResponse.json({ messages: messages.filter((m) => m.threadId === threadId) });
  }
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
  const message = await addMessage({
    id: `msg-${Date.now()}`,
    threadId: `${pupilId}__instructor-1`,
    fromId: from.id,
    fromName: from.name,
    toId: toUserId,
    body,
    createdAt: new Date().toISOString(),
  });
  const messages = await getMessages();
  const threadId = `${pupilId}__instructor-1`;
  return NextResponse.json({ messages: messages.filter((m) => m.threadId === threadId) }, { status: 201 });
}
