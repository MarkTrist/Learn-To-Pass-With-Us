export type Role = "pupil" | "instructor";

/** Mark's qualification, in three real stages:
 * - "free": no trainee licence and not yet qualified — lessons are
 *   given free of charge while Mark trains to become an ADI.
 * - "trainee": DVSA trainee licence held (pink badge).
 * - "adi": fully qualified approved driving instructor (ADI, green
 *   badge).
 * GOV.UK requires a trainee to be described as a "trainee driving
 * instructor" — never "PDI" or "potential driving instructor".
 * The value lives in the site_settings table so Mark can move it
 * forward as he qualifies. The safe default is "free": the site
 * must never claim a licence Mark does not hold. */
export type InstructorStatus = "free" | "trainee" | "adi";

export interface SavedAddress {
  label: string;
  address: string;
}

export interface User {
  id: string;
  name: string;
  email: string;
  role: Role;
  /** Hashed password, when email/password login is used. The demo
   * email login and Google sign-in do not set one (null). */
  passwordHash?: string | null;
  /** Pupils only: true once they have accepted the Terms splash. */
  termsAcceptedAt?: string | null;
  /** Pupils only: date they passed their theory test (YYYY-MM-DD).
   * The theory pass expires 2 years after this date — see
   * lib/theory.ts (theoryExpiryDate). */
  theoryPassDate?: string | null;
  /** Pupils only: booked practical driving test, "YYYY-MM-DDTHH:MM"
   * (minute precision — test times can be e.g. 08:47). Only settable
   * once a theory pass date is entered. */
  drivingTestDateTime?: string | null;
  /** Instructor-only: Mark has physically checked the pupil's
   * licence details in person. */
  licenceCheckedAt?: string | null;
  licenceCheckedBy?: string;
  /** Instructor-only: Mark has physically checked the pupil's
   * vision (number plate at 20 metres) in person. */
  visionCheckedAt?: string | null;
  visionCheckedBy?: string;
  /** Pupils must give their full home address at sign-up. */
  homeAddress?: string;
  /** Optional mobile number (manually added pupils). */
  mobile?: string;
  /** True when Mark added this pupil by hand and they have not
   * yet set a password via the invite link. Cleared when they
   * set a password or sign in with Google. */
  invitePending?: boolean;
  /** When the instructor archived this pupil (ISO timestamp), or
   * null when they are active. Archived pupils are hidden from the
   * pupil list, pricing and other instructor views by default. */
  archivedAt?: string | null;
  /** Pupils only: opted in to "alert me when slots open up"
   * push notifications (see lib/slot-alerts.ts). */
  slotAlerts?: boolean;
  /** Alternative pickup / drop-off addresses, e.g. home, college, work. */
  savedAddresses?: SavedAddress[];
  createdAt: string;
}

export type LessonStatus = "booked" | "cancelled" | "completed";
/** How a lesson is paid for: card (Stripe), cash on the day, free
 * while the instructor trains, or drawn from a block of lessons
 * the pupil bought in advance (see HourCredit below). */
export type PaymentMethod = "stripe" | "cash" | "free" | "block";
export type PaymentStatus = "paid" | "cash-due" | "refunded" | "free";

/** One entry in a pupil's hours ledger. A pupil can buy a block
 * of 10 lessons (10 hours) at 10% off the hourly rate; the hours
 * sit as a balance ("hours still to take") and booking a lesson
 * draws from it. Positive minutes add hours (block purchase,
 * refund of a cancelled lesson, instructor adding hours by hand);
 * negative minutes draw hours for a booked lesson. The balance is
 * the sum of minutes. amountGbp is the money paid for a purchase
 * entry (0 for draws/refunds), so "total paid" can include blocks. */
export interface HourCredit {
  id: string;
  pupilId: string;
  minutes: number;
  amountGbp: number;
  kind: "block-purchase" | "free-block" | "lesson" | "refund" | "manual";
  lessonId?: string;
  stripeSessionId?: string;
  note?: string;
  createdAt: string;
}

export interface Lesson {
  id: string;
  pupilId: string;
  pupilName: string;
  instructorId: string;
  /** ISO date, e.g. 2026-12-09 */
  date: string;
  /** 24h time, e.g. 09:30 */
  startTime: string;
  /** Duration in minutes. */
  durationMinutes: number;
  pickup: string;
  /** Drop-off address — required at booking, may differ from pickup. */
  dropoff?: string;
  status: LessonStatus;
  paymentMethod: PaymentMethod;
  paymentStatus: PaymentStatus;
  /** Price in GBP, e.g. 40 for a 1-hour lesson. For a split
   * lesson (part banked hours, part paid) this is only the
   * paid remainder. */
  priceGbp: number;
  /** Minutes drawn from the pupil's banked block hours for this
   * lesson (0 when none). May be less than the duration on a
   * split lesson; cancelling refunds exactly this many. */
  hoursDrawnMinutes?: number;
  /** True when the lesson is in the pupil's own car (they confirm
   * it is taxed, MOT'd, insured for learner driving and
   * roadworthy when booking). */
  ownCar?: boolean;
  /** True for a practical-test booking: 3 hours blocked in the
   * diary from 1 hour before the test, charged as 2.5 hours. */
  isTest?: boolean;
  /** When the day-before reminder email was sent, if it has been. */
  reminderSentAt?: string | null;
  /** When Mark last tapped "I'm outside" for this lesson. */
  outsideAlertSentAt?: string | null;
  notes?: string;
  /** Stripe Checkout session id, when the lesson was paid by card.
   * Used by the Stripe webhook to avoid creating the same lesson
   * twice if Stripe retries the webhook. */
  stripeSessionId?: string;
  /** Google Calendar event id of this lesson on the booked-lessons
   * calendar (BOOKED_LESSONS_CALENDAR_ID), when live calendar
   * writing is configured — see lib/google-calendar.ts. */
  googleEventId?: string;
  createdAt: string;
}

export interface Message {
  id: string;
  threadId: string;
  fromId: string;
  fromName: string;
  toId: string;
  body: string;
  createdAt: string;
  /** When the recipient opened the thread and saw this message
   * (ISO timestamp), or null while it is still unread. Drives the
   * unread badges and the ✓✓ Read ticks on sent messages. */
  readAt?: string | null;
}

export interface AvailabilitySlot {
  date: string;
  startTime: string;
  endTime: string;
  available: boolean;
  /** Why unavailable, e.g. "Work — Connecteam" or "Booked lesson". */
  reason?: string;
}

/** A pupil asking for a time when no slot is available. */
export interface TimeRequest {
  id: string;
  pupilId: string;
  pupilName: string;
  date: string;
  preferredTime?: string;
  durationMinutes: number;
  pickup: string;
  dropoff: string;
  note?: string;
  status: "pending" | "answered";
  createdAt: string;
}

export interface ProgressItem {
  id: string;
  pupilId: string;
  /** Stable topic key, e.g. "cockpit-drill-safety-checks" — see lib/progress.ts. */
  topicKey: string;
  /** Display name of the topic. */
  topic: string;
  /** 0 = Not started, 1 = Under Full Instruction, 2 = Prompted,
   *  3 = Seldom Prompted, 4 = Independent */
  level: number;
  note?: string;
  updatedAt: string;
}

/**
 * Time the instructor has blocked out — holiday, appointments, days
 * off. No lesson can be booked overlapping it, and lessons keep
 * 30 minutes clear either side (see lib/availability.ts).
 * startTime/endTime null = all day, every day from dateFrom to
 * dateTo inclusive (a holiday range). Timed blocks are one day.
 */
export interface BlockedTime {
  id: string;
  dateFrom: string; // YYYY-MM-DD
  dateTo: string; // YYYY-MM-DD, >= dateFrom
  startTime?: string; // HH:MM, absent = all day
  endTime?: string; // HH:MM
  note?: string; // e.g. "Holiday", "Dentist" — instructor only, never shown to pupils
  createdAt: string;
}

/**
 * A rest day Mark has explicitly opened for lessons on his
 * Schedule page (Dec 2026). Since the Connecteam rule change, a
 * day with no shift in Connecteam is blocked automatically;
 * marking a day open here makes the full teaching day bookable
 * (subject to lessons, blocked time and travel). Existing
 * bookings are never affected by marking or unmarking.
 */
export interface OpenDay {
  date: string; // YYYY-MM-DD
  note?: string;
  createdAt: string;
}
