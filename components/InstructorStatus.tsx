"use client";

import { useEffect, useState } from "react";
import type { InstructorStatus } from "../lib/types";

/**
 * Instructor status line on the home page — Mark's current
 * qualification, read from /api/settings (stored in Postgres, so
 * it survives deploys and is the same for every pupil).
 *
 * Wording follows GOV.UK's trainee licence rules exactly: a
 * trainee must be described as a "trainee driving instructor" —
 * never "PDI" or "potential driving instructor" — and must not be
 * made to seem fully qualified. A qualified instructor is an
 * "Approved Driving Instructor (ADI)". The badge colours are what
 * a pupil sees in the car windscreen: pink for a trainee licence,
 * green for a qualified ADI.
 */
const COPY: Record<InstructorStatus, { title: string; note: string }> = {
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
      .then((d) => setStatus(d.instructorStatus === "adi" ? "adi" : "trainee"))
      .catch(() => setStatus("trainee"));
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
