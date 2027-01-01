import { getUserById } from "./data";
import type { Lesson } from "./types";

/**
 * Email via EmailJS (Mark's account, set up 2026-12-13).
 *
 * Two templates:
 * - Lesson template (EMAILJS_TEMPLATE_LESSON): variables email,
 *   subject, to_name, intro, lesson_date, lesson_time,
 *   pickup_location, lesson_focus, extra. Used for booking
 *   confirmations, cancellations, amendments and day-before
 *   reminders, to the pupil and (except reminders) the instructor.
 * - Password reset template (EMAILJS_TEMPLATE_RESET): variables
 *   email, link.
 *
 * Sending is best-effort: a failed email is logged, never a failed
 * booking. Config comes from Vercel environment variables
 * (EMAILJS_SERVICE_ID, EMAILJS_PUBLIC_KEY, EMAILJS_TEMPLATE_LESSON,
 * EMAILJS_TEMPLATE_RESET); without them email is silently off.
 * EmailJS free tier is 200 emails/month, so keep sends lean.
 */

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL || "https://learn-to-pass-with-us.vercel.app";
const INSTRUCTOR_EMAIL = "marktrist.adi@gmail.com";

export function isEmailConfigured(): boolean {
  return Boolean(
    process.env.EMAILJS_SERVICE_ID &&
      process.env.EMAILJS_PUBLIC_KEY &&
      process.env.EMAILJS_TEMPLATE_LESSON &&
      process.env.EMAILJS_TEMPLATE_RESET,
  );
}

async function sendEmailJs(templateId: string, params: Record<string, string>): Promise<boolean> {
  const serviceId = process.env.EMAILJS_SERVICE_ID;
  const publicKey = process.env.EMAILJS_PUBLIC_KEY;
  if (!serviceId || !publicKey || !templateId) return false;
  try {
    const res = await fetch("https://api.emailjs.com/api/v1.0/email/send", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        service_id: serviceId,
        template_id: templateId,
        user_id: publicKey,
        // Server-side sends need the private key as accessToken
        // (EmailJS Account → Security → API access: Hybrid).
        ...(process.env.EMAILJS_PRIVATE_KEY
          ? { accessToken: process.env.EMAILJS_PRIVATE_KEY }
          : {}),
        template_params: params,
      }),
    });
    if (!res.ok) {
      console.warn(`[email] EmailJS send failed (${res.status}):`, await res.text().catch(() => ""));
      return false;
    }
    return true;
  } catch (err) {
    console.warn("[email] EmailJS send failed:", err instanceof Error ? err.message : err);
    return false;
  }
}

function formatLessonDate(date: string): string {
  const d = new Date(`${date}T00:00:00Z`);
  return d.toLocaleDateString("en-GB", {
    weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC",
  });
}

function endTime(lesson: Lesson): string {
  const [h, m] = lesson.startTime.split(":").map(Number);
  const total = h * 60 + (m || 0) + lesson.durationMinutes;
  return `${String(Math.floor(total / 60) % 24).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
}

export type LessonEmailKind = "booked" | "cancelled" | "amended" | "reminder";

/** Send the lesson email for a booking event. Pupil always;
 * instructor too except for reminders. Best-effort. */
export async function sendLessonEmails(kind: LessonEmailKind, lesson: Lesson, reason?: string): Promise<void> {
  const templateId = process.env.EMAILJS_TEMPLATE_LESSON;
  if (!templateId) return;
  const pupil = await getUserById(lesson.pupilId).catch(() => undefined);
  const what = lesson.isTest ? "driving test booking" : "driving lesson";
  const when = `${lesson.startTime}–${endTime(lesson)}`;
  const focus = lesson.isTest
    ? "Practical test (3 hours blocked, charged as 2.5 hours)"
    : `${lesson.durationMinutes} minute lesson${lesson.ownCar ? " in your own car" : ""}`;
  const insurance = lesson.ownCar
    ? "Please make sure your car is taxed, has a valid MOT, is insured for learner driving with your instructor supervising, is roadworthy and has L plates front and back."
    : "Please bring proof of your temporary learner insurance for the tuition car — the lesson cannot go ahead without cover.";
  const base = {
    lesson_date: formatLessonDate(lesson.date),
    lesson_time: when,
    pickup_location: lesson.pickup,
    lesson_focus: focus,
  };

  const pupilText: Record<LessonEmailKind, { subject: string; intro: string; extra: string }> = {
    booked: {
      subject: lesson.isTest ? "Your driving test booking is confirmed" : "Your driving lesson is booked",
      intro: `Your ${what} with Learn To Pass With Us is booked:`,
      extra: `${insurance} You can see or change it at ${SITE_URL}/schedule`,
    },
    cancelled: {
      subject: lesson.isTest ? "Your driving test booking has been cancelled" : "Your driving lesson has been cancelled",
      intro: `Your ${what} with Learn To Pass With Us has been cancelled:`,
      extra: `${reason ? `Reason given: ${reason} ` : ""}Book another time at ${SITE_URL}/book`,
    },
    amended: {
      subject: "Your driving lesson has been changed",
      intro: `Your ${what} with Learn To Pass With Us has been changed to:`,
      extra: `${insurance} See it at ${SITE_URL}/schedule`,
    },
    reminder: {
      subject: lesson.isTest ? "Reminder: your driving test tomorrow" : "Driving lesson reminder — tomorrow",
      intro: `A friendly reminder from Learn To Pass With Us that your ${what} is tomorrow:`,
      extra: `${insurance} Please reply to this email or message your instructor if you cannot make it.`,
    },
  };

  if (pupil?.email) {
    await sendEmailJs(templateId, {
      ...base,
      email: pupil.email,
      to_name: pupil.name,
      subject: pupilText[kind].subject,
      intro: pupilText[kind].intro,
      extra: pupilText[kind].extra,
    });
  }

  if (kind !== "reminder") {
    const verb = kind === "booked" ? "booked" : kind === "cancelled" ? "cancelled" : "changed";
    await sendEmailJs(templateId, {
      ...base,
      email: INSTRUCTOR_EMAIL,
      to_name: "Mark",
      subject: `${lesson.pupilName} ${verb} a ${what}`,
      intro: `${lesson.pupilName} has ${verb} a ${what}:`,
      extra: `${kind === "cancelled" && reason ? `Reason given: ${reason} ` : ""}See your schedule at ${SITE_URL}/schedule`,
    });
  }
}

/** Password-reset email with the one-hour link. */
export async function sendPasswordResetEmail(email: string, token: string): Promise<boolean> {
  const templateId = process.env.EMAILJS_TEMPLATE_RESET;
  if (!templateId) return false;
  return sendEmailJs(templateId, {
    email,
    link: `${SITE_URL}/reset-password?token=${encodeURIComponent(token)}`,
  });
}

/** New-pupil signup email to the instructor (Dec 2026). Reuses the
 * lesson template's variables. Best-effort — never blocks signup. */
export async function sendNewPupilEmail(pupil: {
  name: string; email: string; homeAddress?: string; createdAt?: string;
}): Promise<void> {
  const templateId = process.env.EMAILJS_TEMPLATE_LESSON;
  if (!templateId) return;
  const when = new Date(pupil.createdAt || Date.now()).toLocaleString("en-GB", {
    weekday: "long", day: "numeric", month: "long", year: "numeric",
    hour: "2-digit", minute: "2-digit", timeZone: "Europe/London",
  });
  await sendEmailJs(templateId, {
    email: INSTRUCTOR_EMAIL,
    to_name: "Mark",
    subject: `New pupil signed up: ${pupil.name}`,
    intro: `${pupil.name} has just signed up to Learn To Pass With Us.`,
    lesson_date: when,
    lesson_time: pupil.email,
    pickup_location: pupil.homeAddress || "Home address not given yet (Google sign-up)",
    lesson_focus: "New pupil account",
    extra: `See your pupils at ${SITE_URL}/pupils`,
  }).catch(() => false);
}

/** Invite email for a pupil Mark added by hand (Jan 2027). Reuses
 * the lesson template's variables; the one-time set-password link
 * (7-day expiry, single use — password_resets) is in `extra`.
 * Returns whether EmailJS accepted it, so the instructor UI can
 * say plainly if the email did not go and offer the copy-paste
 * text instead. */
export async function sendPupilInviteEmail(
  pupil: { name: string; email: string },
  inviteLink: string,
): Promise<boolean> {
  const templateId = process.env.EMAILJS_TEMPLATE_LESSON;
  if (!templateId) return false;
  const firstName = (pupil.name || "").trim().split(/\s+/)[0] || "there";
  return sendEmailJs(templateId, {
    email: pupil.email,
    to_name: pupil.name,
    subject: "Your Learn To Pass With Us account — set your password",
    intro: `Hi ${firstName}, Mark has set up your Learn To Pass With Us account for you.`,
    lesson_date: "Set your password to get started",
    lesson_time: "This link works once and expires in 7 days",
    pickup_location: SITE_URL,
    lesson_focus: "Your pupil account is ready",
    extra: `Set your password here: ${inviteLink} — then log in at ${SITE_URL}/pupil/login with this email address (${pupil.email}) and the password you choose. You can see your lessons, book new ones and message Mark there. If the link has expired, ask Mark to send a new one.`,
  });
}
