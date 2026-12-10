"use client";

import { useEffect, useState } from "react";
import type { InstructorStatus } from "../lib/types";

/**
 * Prices card on the home page. The prices shown depend on the
 * instructor status (see /api/settings): while lessons are free,
 * the card says so and shows the prices that will apply once the
 * instructor is qualified — it must never present £40/£60/£80 as
 * the current price of a free lesson.
 */
export default function PricesSection() {
  const [isFree, setIsFree] = useState(false);

  useEffect(() => {
    fetch("/api/settings")
      .then((r) => r.json())
      .then((d) => setIsFree(d.instructorStatus === "free"))
      .catch(() => setIsFree(false));
  }, []);

  return (
    <section className="card">
      <h2>Prices</h2>
      {isFree ? (
        <p>Lessons are currently free of charge while your instructor trains to become a qualified ADI. Once qualified, prices will be: 1 hour £40 · 1.5 hours £60 · 2 hours £80. Lessons run 7am–6pm. Your instructor may set a different price for you — that price is applied when you book.</p>
      ) : (
        <p>1 hour £40 · 1.5 hours £60 · 2 hours £80. Lessons run 7am–6pm. Your instructor may set a different price for you — that price is applied when you book.</p>
      )}
    </section>
  );
}
