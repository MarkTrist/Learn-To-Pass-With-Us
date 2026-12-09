import { NextResponse } from "next/server";
import { lessons } from "../../../../lib/data";
import { lessonToIcs } from "../../../../lib/calendar";

/** GET /api/calendar/ics?id=lesson-1 — download an .ics file for a lesson. */
export async function GET(req: Request) {
  const id = new URL(req.url).searchParams.get("id");
  const lesson = lessons.find((l) => l.id === id);
  if (!lesson) return NextResponse.json({ error: "Lesson not found." }, { status: 404 });
  return new NextResponse(lessonToIcs(lesson), {
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": `attachment; filename="${lesson.date}-driving-lesson.ics"`,
    },
  });
}
