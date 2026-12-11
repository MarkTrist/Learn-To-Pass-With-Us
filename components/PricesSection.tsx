"use client";

import { useEffect, useState } from "react";

/**
 * Prices card on the home page. The prices shown depend on the
 * instructor status and the standard prices the instructor has set
 * (see /api/settings): while lessons are free, the card says so and
 * shows the prices that will apply once the instructor is
 * qualified — it must never present the standard prices as the
 * current price of a free lesson. The block of 10 lessons (10
 * hours at 10% off the hourly rate) can be bought either way —
 * while lessons are free the hours bank ready for when charging
 * starts.
 */
export default function PricesSection() {
  const [isFree, setIsFree] = useState(false);
  // Standard prices from the server; the defaults below show until
  // the fetch lands (and if it fails).
  const [prices, setPrices] = useState<Record<number, number>>({ 60: 40, 90: 60, 120: 80 });

  useEffect(() => {
    fetch("/api/settings")
      .then((r) => r.json())
      .then((d) => {
        setIsFree(d.instructorStatus === "free");
        if (d.prices) {
          setPrices({
            60: d.prices[60] ?? 40,
            90: d.prices[90] ?? 60,
            120: d.prices[120] ?? 80,
          });
        }
      })
      .catch(() => setIsFree(false));
  }, []);

  return (
    <section className="card">
      <h2>Prices</h2>
      {isFree ? (
        <>
          <p>Lessons are currently free of charge while your instructor trains to become a qualified ADI. Once qualified, prices will be: 1 hour £{prices[60]} · 1.5 hours £{prices[90]} · 2 hours £{prices[120]}. First lesson 7am, last lesson starts 6pm, seven days a week. Your instructor may set a different price for you — that price is applied when you book.</p>
          <p>Block of 10 lessons (10 hours): free while your instructor trains — add the hours to your account and book against them. Once qualified, a block will cost £{prices[60] * 9} (10% off the hourly rate); hours you&apos;ve already banked stay yours to use.</p>
        </>
      ) : (
        <>
          <p>1 hour £{prices[60]} · 1.5 hours £{prices[90]} · 2 hours £{prices[120]}. First lesson 7am, last lesson starts 6pm, seven days a week. Your instructor may set a different price for you — that price is applied when you book.</p>
          <p>Block of 10 lessons (10 hours): £{prices[60] * 9} — 10% off the hourly rate, book against the hours whenever suits you.</p>
        </>
      )}
    </section>
  );
}
