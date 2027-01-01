"use client";

import { useState } from "react";
import type { Lesson } from "../lib/types";
import AddressInput from "./AddressInput";

/**
 * Amend / Cancel controls for a booked lesson, shared by Schedule
 * and Dashboard so both behave identically (Dec 2026):
 * - Cancel opens a pop-up with an optional reason, which is sent
 *   with the cancellation and included in the emails.
 * - Amend edits date, time, pickup and drop-off. The server
 *   re-checks timing (travel, gaps, shift buffers) and rejects
 *   changes that no longer fit, leaving the booking unchanged.
 */
export default function LessonActions({
  lesson,
  session,
  onLessons,
  onMessage,
  showInstructorActions,
}: {
  lesson: Lesson;
  session: { id?: string; role?: string } | null;
  onLessons: (lessons: Lesson[]) => void;
  onMessage: (message: string) => void;
  showInstructorActions?: boolean;
}) {
  const [amending, setAmending] = useState(false);
  const [date, setDate] = useState(lesson.date);
  const [time, setTime] = useState(lesson.startTime);
  const [pickup, setPickup] = useState(lesson.pickup);
  const [dropoff, setDropoff] = useState(lesson.dropoff || lesson.pickup);
  const [cancelling, setCancelling] = useState(false);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [confirmingOutside, setConfirmingOutside] = useState(false);
  const [outsideSentAt, setOutsideSentAt] = useState<string | null>(lesson.outsideAlertSentAt || null);

  async function patch(body: Record<string, unknown>, done: string, fail: string): Promise<boolean> {
    setBusy(true);
    try {
      const res = await fetch("/api/bookings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...body, pupilId: session?.id, role: session?.role }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        if (data.lessons) onLessons(data.lessons);
        onMessage(done);
        return true;
      }
      onMessage(data.error || fail);
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function confirmCancel() {
    const ok = await patch(
      { id: lesson.id, status: "cancelled", cancelReason: reason.trim() || undefined },
      "Lesson cancelled.",
      "Could not cancel.",
    );
    if (ok) setCancelling(false);
  }

  async function saveAmend() {
    if (!date || !time || !pickup.trim() || !dropoff.trim()) {
      onMessage("Date, time, pickup and drop-off are all needed to amend a lesson.");
      return;
    }
    const ok = await patch(
      { id: lesson.id, date, startTime: time, pickup: pickup.trim(), dropoff: dropoff.trim() },
      "Lesson amended.",
      "Could not amend.",
    );
    if (ok) setAmending(false);
  }

  const todayLondon = new Date().toLocaleDateString("en-CA", { timeZone: "Europe/London" });
  const isToday = lesson.date === todayLondon && lesson.status === "booked";
  const outsideSentTime = outsideSentAt
    ? new Date(outsideSentAt).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/London" })
    : null;
  const outsideCooldown = outsideSentAt
    ? Date.now() - new Date(outsideSentAt).getTime() < 15 * 60 * 1000
    : false;

  async function sendOutside() {
    setBusy(true);
    try {
      const res = await fetch("/api/lessons/outside", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ lessonId: lesson.id, instructorId: session?.id }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        setOutsideSentAt(data.lesson?.outsideAlertSentAt || new Date().toISOString());
        setConfirmingOutside(false);
        onMessage(
          data.push?.sent > 0
            ? `Outside alert sent to ${lesson.pupilName} (push + site message).`
            : `Outside alert saved as a site message for ${lesson.pupilName} — no push device reached, so they may not see it until they open the site.`,
        );
      } else {
        if (data.lesson?.outsideAlertSentAt) setOutsideSentAt(data.lesson.outsideAlertSentAt);
        setConfirmingOutside(false);
        onMessage(data.error || "Could not send the outside alert.");
      }
    } finally {
      setBusy(false);
    }
  }

  if (amending) {
    return (
      <div style={{ marginTop: 12 }}>
        <p>
          <label>New date <input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></label>{" "}
          <label>New time <input type="time" value={time} onChange={(e) => setTime(e.target.value)} /></label>
        </p>
        <p>
          <label>Pickup address</label>
          <AddressInput value={pickup} onChange={setPickup} placeholder="Start typing the pickup address and pick it from the list" required />
        </p>
        <p>
          <label>Drop-off address</label>
          <AddressInput value={dropoff} onChange={setDropoff} placeholder="Start typing the drop-off address and pick it from the list" required />
        </p>
        <p className="muted">Changing the pickup or drop-off re-checks travel time to the lessons either side — if it no longer fits, the booking stays as it is.</p>
        <p>
          <button type="button" className="secondary" disabled={busy} onClick={saveAmend}>Save changes</button>{" "}
          <button type="button" disabled={busy} onClick={() => setAmending(false)}>Keep as is</button>
        </p>
      </div>
    );
  }

  return (
    <>
      {isToday && outsideSentTime && (
        <p className="muted">
          {session?.role === "instructor"
            ? `Outside alert sent at ${outsideSentTime}.`
            : `🚗 Mark sent an "I'm outside" alert at ${outsideSentTime} — he's at your pickup point.`}
        </p>
      )}
      {isToday && session?.role === "instructor" && (
        <p style={{ marginTop: 12 }}>
          <button
            type="button"
            disabled={busy || outsideCooldown}
            onClick={() => setConfirmingOutside(true)}
            style={{ fontSize: "1.05em", padding: "10px 18px" }}
          >
            {outsideCooldown
              ? `Outside alert sent ${outsideSentTime}`
              : outsideSentAt
                ? "Send again — I'm outside"
                : "I'm outside"}
          </button>
        </p>
      )}
      <p style={{ marginTop: 12 }}>
        <button type="button" className="secondary" onClick={() => { setDate(lesson.date); setTime(lesson.startTime); setPickup(lesson.pickup); setDropoff(lesson.dropoff || lesson.pickup); setAmending(true); }}>Amend</button>{" "}
        <button type="button" className="danger" onClick={() => { setReason(""); setCancelling(true); }}>Cancel lesson</button>
        {showInstructorActions && session?.role === "instructor" && (
          <>
            {" "}<button type="button" disabled={busy} onClick={() => patch({ id: lesson.id, status: "completed" }, "Lesson marked as done.", "Could not update that lesson.")}>Lesson done</button>
            {(lesson.paymentMethod === "cash" || lesson.paymentMethod === "block") && lesson.paymentStatus === "cash-due" && (
              <>{" "}<button type="button" className="secondary" disabled={busy} onClick={() => patch({ id: lesson.id, paymentStatus: "paid" }, "Cash received — marked as paid.", "Could not update that lesson.")}>Cash received</button></>
            )}
          </>
        )}
      </p>
      {confirmingOutside && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Send outside alert">
          <div className="modal">
            <h2>Tell {lesson.pupilName} you're outside?</h2>
            <p>
              This sends {lesson.pupilName} a push notification and a site message now:
              "I'm outside your pickup point ({lesson.pickup}) for your {lesson.startTime} lesson."
              No email is sent. You can send it again after 15 minutes if needed.
            </p>
            <p>
              <button type="button" disabled={busy} onClick={sendOutside}>Yes — I'm outside, send it</button>{" "}
              <button type="button" className="secondary" disabled={busy} onClick={() => setConfirmingOutside(false)}>Not yet</button>
            </p>
          </div>
        </div>
      )}
      {cancelling && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Cancel lesson">
          <div className="modal">
            <h2>Cancel this lesson?</h2>
            <p>{lesson.pupilName} — {lesson.date} at {lesson.startTime}, pickup {lesson.pickup}.</p>
            <p>
              <label>Reason (optional — included in the cancellation email)
                <textarea
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="e.g. Sorry, my work shift has changed"
                  rows={3}
                  maxLength={500}
                  style={{ width: "100%" }}
                />
              </label>
            </p>
            <p>
              <button type="button" className="danger" disabled={busy} onClick={confirmCancel}>Confirm cancel</button>{" "}
              <button type="button" className="secondary" disabled={busy} onClick={() => setCancelling(false)}>Keep lesson</button>
            </p>
          </div>
        </div>
      )}
    </>
  );
}
