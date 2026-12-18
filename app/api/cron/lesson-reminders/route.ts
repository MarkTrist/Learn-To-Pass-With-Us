export const dynamic = "force-dynamic";

import { NextResponse } from "next/server";
import { getLessons, updateLesson } from "../../../../lib/data";
import { sendLessonEmails } from "../../../../lib/email";
import { sendLessonPush } from "../../../../lib/push";

/**
 * Day-before lesson reminders. Vercel Cron calls this daily
 * (see vercel.json); it emails every pupil with a booked lesson
 * tomorrow who has not had a reminder yet, and stamps
 * reminder_sent_at so nobody is emailed twice. When CRON_SECRET
 * is set, Vercel sends it as a Bearer token and it is required.
 */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (secret && req.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Unauthorised." }, { status: 401 });
  }
  // Tomorrow in London time.
  const londonToday = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/London" }).format(new Date());
  const d = new Date(`${londonToday}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  const tomorrow = d.toISOString().slice(0, 10);

  const lessons = await getLessons();
  const due = lessons.filter(
    (l) => l.status === "booked" && l.date === tomorrow && !l.reminderSentAt,
  );
  let sent = 0;
  for (const lesson of due) {
    await sendLessonEmails("reminder", lesson).catch(() => undefined);
    await sendLessonPush("reminder", lesson).catch(() => undefined);
    await updateLesson(lesson.id, { reminderSentAt: new Date().toISOString() });
    sent += 1;
  }
  return NextResponse.json({ date: tomorrow, remindersSent: sent });
}
