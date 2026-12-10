"use client";

import { useEffect, useState } from "react";
import type { InstructorStatus } from "../lib/types";

/**
 * Instructor status line on the home page — Mark's current
 * qualification, read from /api/settings (stored in Postgres, so
 * it survives deploys and is the same for every pupil).
 *
 * Three real stages:
 * - "free": no trainee licence yet, lessons free of charge while
 *   Mark trains to become an ADI. The site must not claim a pink
 *   licence he does not hold, or that he is qualified.
 * - "trainee": DVSA trainee licence held. GOV.UK requires the
 *   wording "trainee driving instructor" — never "PDI" or
 *   "potential driving instructor" — and the instructor must not
 *   be made to seem fully qualified.
 * - "adi": fully qualified Approved Driving Instructor (ADI).
 * The badge colours are what a pupil sees in the car windscreen:
 * pink for a trainee licence, green for a qualified ADI.
 */
const COPY: Record<InstructorStatus, { title: string; note: string }> = {
  free: {
    title: "Free Lessons While Your Instructor Trains",
    note: "Your instructor is training to become a fully qualified Approved Driving Instructor (ADI). Lessons are currently free of charge — no payment is taken. The prices below will apply once your instructor is qualified.",
  },
  trainee: {
    title: "Trainee Driving Instructor",
    note: "Your instructor holds a DVSA trainee licence — the pink trainee licence is displayed in the tuition car while lessons are given.",
  },
  adi: {
    title: "Approved Driving Instructor (ADI)",
    note: "Your instructor is a fully qualified ADI — the green ADI badge is displayed in the tuition car while lessons are given.",
  },
};

export default function InstructorStatus() {
  const [status, setStatus] = useState<InstructorStatus | null>(null);

  useEffect(() => {
    fetch("/api/settings")
      .then((r) => r.json())
      .then((d) =>
        setStatus(
          d.instructorStatus === "trainee" || d.instructorStatus === "adi"
            ? d.instructorStatus
            : "free",
        ),
      )
      .catch(() => setStatus("free"));
  }, []);

  if (!status) return null;
  const copy = COPY[status];
  return (
    <p>
      <strong>{copy.title}</strong>
      <br />
      <span className="muted">{copy.note}</span>
    </p>
  );
}
