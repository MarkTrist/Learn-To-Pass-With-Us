import type { Lesson, Message, ProgressItem, TimeRequest, User } from "./types";

/**
 * DEMO DATA STORE — in-memory only.
 *
 * This is deliberately simple so the site runs on Vercel with no database.
 * It resets when the server restarts. For production, replace this file
 * with a real database (e.g. Vercel Postgres / Supabase) behind the same
 * function names — the API routes in app/api/* already call these helpers.
 *
 * No real user data, secrets or payment details are stored here.
 */

// --- Users ---------------------------------------------------------------
export const users: User[] = [
  {
    id: "instructor-1",
    name: "Mark",
    email: "instructor@learntopasswithus.example",
    role: "instructor",
    createdAt: new Date().toISOString(),
  },
  {
    id: "pupil-1",
    name: "Demo Pupil",
    email: "pupil@example.com",
    role: "pupil",
    termsAcceptedAt: new Date().toISOString(),
    licenceStatus: "not-started",
    homeAddress: "12 Example Street, Bognor Regis PO21 1AA",
    savedAddresses: [
      { label: "Home", address: "12 Example Street, Bognor Regis PO21 1AA" },
      { label: "College", address: "Chichester College, Westgate Fields, Chichester PO19 1SB" },
    ],
    createdAt: new Date().toISOString(),
  },
];

// --- Lessons -------------------------------------------------------------
export const lessons: Lesson[] = [
  {
    id: "lesson-1",
    pupilId: "pupil-1",
    pupilName: "Demo Pupil",
    instructorId: "instructor-1",
    // 10:00 on 2026-12-10: finishes 11:00, well before the 14:30 coach
    // shift that day (lessons must finish 1 hour before work starts).
    date: "2026-12-10",
    startTime: "10:00",
    durationMinutes: 60,
    pickup: "12 Example Street, Bognor Regis PO21 1AA",
    dropoff: "Chichester College, Westgate Fields, Chichester PO19 1SB",
    status: "booked",
    paymentMethod: "cash",
    paymentStatus: "cash-due",
    priceGbp: 40,
    notes: "First lesson — controls and moving off.",
    createdAt: new Date().toISOString(),
  },
];

// --- Time requests (pupil asked for a time with no slot available) -------
export const timeRequests: TimeRequest[] = [];

export function addTimeRequest(r: TimeRequest) {
  timeRequests.push(r);
  return r;
}

// --- Messages ------------------------------------------------------------
export const messages: Message[] = [
  {
    id: "msg-1",
    threadId: "pupil-1__instructor-1",
    fromId: "instructor-1",
    fromName: "Mark",
    toId: "pupil-1",
    body: "Hi — looking forward to your lesson on Wednesday. Please bring your provisional licence.",
    createdAt: new Date().toISOString(),
  },
];

// --- Progress (placeholder topics — replace with Mark's screenshot layout) --
export const progressTopics = [
  "Cockpit drill & controls",
  "Moving off & stopping",
  "Junctions",
  "Roundabouts",
  "Manoeuvres — turn in the road",
  "Manoeuvres — reverse bay park",
  "Manoeuvres — parallel park",
  "Emergency stop",
  "Independent driving",
  "Mock test",
];

export const progress: ProgressItem[] = progressTopics.map((topic, i) => ({
  id: `progress-${i + 1}`,
  pupilId: "pupil-1",
  topic,
  level: i < 2 ? 2 : 0,
  note: i === 0 ? "Confident with controls." : undefined,
  updatedAt: new Date().toISOString(),
}));

// --- Helpers -------------------------------------------------------------
export function findUserByEmail(email: string) {
  return users.find((u) => u.email.toLowerCase() === email.toLowerCase());
}

export function addLesson(lesson: Lesson) {
  lessons.push(lesson);
  return lesson;
}

export function updateLesson(id: string, patch: Partial<Lesson>) {
  const lesson = lessons.find((l) => l.id === id);
  if (!lesson) return null;
  Object.assign(lesson, patch);
  return lesson;
}

export function updateUser(id: string, patch: Partial<User>) {
  const user = users.find((u) => u.id === id);
  if (!user) return null;
  Object.assign(user, patch);
  return user;
}

export function deleteUser(id: string) {
  const i = users.findIndex((u) => u.id === id);
  if (i >= 0) users.splice(i, 1);
  for (let j = lessons.length - 1; j >= 0; j--) {
    if (lessons[j].pupilId === id || lessons[j].instructorId === id) {
      lessons.splice(j, 1);
    }
  }
  return true;
}
