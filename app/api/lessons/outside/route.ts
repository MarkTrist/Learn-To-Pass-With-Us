import { NextResponse } from "next/server";
import { addMessage, claimOutsideAlert, getLessonById, getUserById } from "../../../../lib/data";
import { sendPushToUser } from "../../../../lib/push";

/**
 * POST /api/lessons/outside { lessonId, instructorId }
 * Mark taps "I'm outside" on today's lesson (Schedule/Dashboard).
 * Sends the pupil a push notification (high urgency) and a site
 * message (unread badge in Messages). No email — Mark's choice,
 * 2027-01-01: email is too slow for "come out now".
 * Anti-spam: claimOutsideAlert atomically allows one alert per
 * lesson per 15 minutes; the sent time is stored on the lesson
 * and shown to both Mark and the pupil on Schedule.
 */
export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));
  const { lessonId, instructorId } = body as { lessonId?: string; instructorId?: string };
  if (!lessonId || !instructorId) {
    return NextResponse.json({ error: "Missing lesson or instructor." }, { status: 400 });
  }
  const instructor = await getUserById(instructorId).catch(() => undefined);
  if (!instructor || instructor.role !== "instructor") {
    return NextResponse.json({ error: "Only the instructor can send this." }, { status: 403 });
  }
  const lesson = await getLessonById(lessonId);
  if (!lesson) return NextResponse.json({ error: "Lesson not found." }, { status: 404 });
  if (lesson.status !== "booked") {
    return NextResponse.json({ error: "That lesson is not booked any more." }, { status: 409 });
  }
  const todayLondon = new Date().toLocaleDateString("en-CA", { timeZone: "Europe/London" });
  if (lesson.date !== todayLondon) {
    return NextResponse.json(
      { error: "I'm outside can only be sent on the day of the lesson." },
      { status: 409 },
    );
  }
  const claimed = await claimOutsideAlert(lessonId);
  if (!claimed) {
    return NextResponse.json(
      { error: "Already sent in the last 15 minutes — give them a moment, or send again after that.", lesson },
      { status: 409 },
    );
  }
  const firstName = (claimed.pupilName || "").trim().split(/\s+/)[0] || "there";
  const text = `Hi ${firstName}, I'm outside your pickup point (${claimed.pickup}) for your ${claimed.startTime} lesson. See you in a moment! — Mark`;
  const push = await sendPushToUser(claimed.pupilId, {
    title: "Mark is outside 🚗",
    body: text,
    url: "/schedule",
  });
  await addMessage({
    id: `msg-${Date.now()}-outside-${claimed.id}`,
    threadId: `${claimed.pupilId}__instructor-1`,
    fromId: "instructor-1",
    fromName: "Mark",
    toId: claimed.pupilId,
    body: text,
    createdAt: new Date().toISOString(),
    readAt: null,
  }).catch(() => undefined);
  return NextResponse.json({ lesson: claimed, push });
}
