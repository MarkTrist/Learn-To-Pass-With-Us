// web-push v4 is ESM with named exports and no default export;
// a default import is undefined in the Next serverless bundle.
import * as webpush from "web-push";
import { ensureSchema, sql } from "./db";
import type { Lesson } from "./types";

/**
 * Web Push notifications (Dec 2026). Best-effort, like email: a
 * failed push is logged, never a failed booking/signup.
 *
 * Config (Vercel env vars, never in code):
 *   NEXT_PUBLIC_VAPID_PUBLIC_KEY — public, safe in the browser
 *   VAPID_PRIVATE_KEY            — secret, Vercel only
 *   VAPID_SUBJECT                — e.g. mailto:marktrist.adi@gmail.com
 * Without all three, push is silently disabled and the
 * "Enable notifications" button explains it is not set up yet.
 * Emails are unchanged either way — push is an extra, not a
 * replacement (iPhone needs the site added to the home screen).
 */

/** Env values pasted into Vercel can carry stray whitespace or
 * surrounding quotes; web-push then rejects them in
 * setVapidDetails even though a presence check passes — which
 * made sends report "not configured" while the subscribe check
 * said configured. Clean them before use. */
function cleanEnv(value: string | undefined): string {
  return (value || "").trim().replace(/^["']|["']$/g, "").trim();
}

function vapidSubject(): string {
  const subject = cleanEnv(process.env.VAPID_SUBJECT);
  // web-push requires a mailto: or https: subject; a bare email
  // address (easy to paste into Vercel) is rejected.
  if (subject && !/^(mailto:|https?:\/\/)/i.test(subject) && subject.includes("@")) {
    return `mailto:${subject}`;
  }
  return subject;
}

export function isPushConfigured(): boolean {
  return Boolean(
    cleanEnv(process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY) &&
      cleanEnv(process.env.VAPID_PRIVATE_KEY) &&
      vapidSubject(),
  );
}

function configure(): boolean {
  if (!isPushConfigured()) return false;
  webpush.setVapidDetails(
    vapidSubject(),
    cleanEnv(process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY),
    cleanEnv(process.env.VAPID_PRIVATE_KEY),
  );
  return true;
}

export interface PushPayload {
  title: string;
  body: string;
  url?: string;
}

export interface PushResult {
  configured: boolean;
  subscriptions: number;
  sent: number;
  failed: number;
  statuses: number[];
  /** Why sending failed before any device was tried, if it did. */
  error?: string;
}

/** Send to every device a user has enabled notifications on.
 * Expired subscriptions (404/410) are deleted. Never throws;
 * returns counts/status codes so a test send can report honestly
 * instead of failures vanishing into the server log. */
export async function sendPushToUser(userId: string, payload: PushPayload): Promise<PushResult> {
  const result: PushResult = { configured: isPushConfigured(), subscriptions: 0, sent: 0, failed: 0, statuses: [] };
  try {
    if (!result.configured) return result;
    // configure() throws on malformed VAPID values; that must not
    // be reported as "not configured" — configured stays true and
    // the real error is surfaced via result.error.
    await ensureSchema();
    const { rows } = await sql`
      SELECT endpoint, p256dh, auth FROM push_subscriptions WHERE user_id = ${userId}`;
    result.subscriptions = rows.length;
    configure();
    await Promise.all(
      rows.map(async (row) => {
        try {
          const res = await webpush.sendNotification(
            { endpoint: row.endpoint as string, keys: { p256dh: row.p256dh as string, auth: row.auth as string } },
            JSON.stringify(payload),
            // High urgency + a day to deliver: without these Android
            // can sit on a push while the phone dozes.
            { TTL: 86400, urgency: "high" },
          );
          result.sent += 1;
          if (res?.statusCode) result.statuses.push(res.statusCode);
        } catch (err) {
          result.failed += 1;
          const status = (err as { statusCode?: number })?.statusCode;
          if (status) result.statuses.push(status);
          if (status === 404 || status === 410) {
            await sql`DELETE FROM push_subscriptions WHERE endpoint = ${row.endpoint as string}`.catch(() => undefined);
          } else {
            console.warn("[push] send failed:", status || (err instanceof Error ? err.message : err));
          }
        }
      }),
    );
  } catch (err) {
    result.error = err instanceof Error ? err.message : String(err);
    console.warn("[push] sendPushToUser failed:", result.error);
  }
  return result;
}

/** Instructor user id (seeded row). */
export const INSTRUCTOR_USER_ID = "instructor-1";

function lessonWhen(lesson: Lesson): string {
  const d = new Date(`${lesson.date}T00:00:00Z`);
  const date = d.toLocaleDateString("en-GB", {
    weekday: "short", day: "numeric", month: "short", timeZone: "UTC",
  });
  return `${date} at ${lesson.startTime}`;
}

/** Push for a lesson event: pupil + instructor (reminder: pupil only). */
export async function sendLessonPush(
  kind: "booked" | "cancelled" | "amended" | "reminder",
  lesson: Lesson,
  reason?: string,
): Promise<void> {
  const what = lesson.isTest ? "driving test booking" : "driving lesson";
  const when = lessonWhen(lesson);
  const pupilText: Record<typeof kind, PushPayload> = {
    booked: { title: "Lesson booked", body: `Your ${what} is booked for ${when}. Pickup: ${lesson.pickup}`, url: "/schedule" },
    cancelled: { title: "Lesson cancelled", body: `Your ${what} on ${when} has been cancelled.${reason ? ` Reason given: ${reason}` : ""}`, url: "/schedule" },
    amended: { title: "Lesson changed", body: `Your ${what} is now ${when}. Pickup: ${lesson.pickup}`, url: "/schedule" },
    reminder: { title: "Lesson tomorrow", body: `Reminder: your ${what} is tomorrow, ${when}. Pickup: ${lesson.pickup}`, url: "/schedule" },
  };
  await sendPushToUser(lesson.pupilId, pupilText[kind]);
  if (kind !== "reminder") {
    const verb = kind === "booked" ? "booked" : kind === "cancelled" ? "cancelled" : "changed";
    await sendPushToUser(INSTRUCTOR_USER_ID, {
      title: `${lesson.pupilName} ${verb} a ${what}`,
      body: `${when}. Pickup: ${lesson.pickup}${kind === "cancelled" && reason ? ` Reason given: ${reason}` : ""}`,
      url: "/schedule",
    });
  }
}

/** Push to the instructor when a new pupil signs up. */
export async function sendNewPupilPush(name: string): Promise<void> {
  await sendPushToUser(INSTRUCTOR_USER_ID, {
    title: "New pupil signed up",
    body: `${name} has just signed up to Learn To Pass With Us.`,
    url: "/pupils",
  });
}
