import { NextResponse } from "next/server";
import { messages } from "../../../lib/data";

/** GET /api/messages — demo thread between pupil-1 and instructor-1. */
export async function GET() {
  return NextResponse.json({ messages });
}

/** POST /api/messages — send a message. Body: { body } */
export async function POST(req: Request) {
  const { body } = await req.json().catch(() => ({}));
  if (!body || typeof body !== "string") {
    return NextResponse.json({ error: "Message text is required." }, { status: 400 });
  }
  messages.push({
    id: `msg-${Date.now()}`,
    threadId: "pupil-1__instructor-1",
    fromId: "pupil-1",
    fromName: "Demo Pupil",
    toId: "instructor-1",
    body,
    createdAt: new Date().toISOString(),
  });
  return NextResponse.json({ messages }, { status: 201 });
}
