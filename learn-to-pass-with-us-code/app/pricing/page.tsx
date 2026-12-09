"use client";

import { useEffect, useState } from "react";
import Link from "next/link";

interface PupilPrices { id: string; name: string; email: string; prices: Record<string, number>; }

export default function PricingPage() {
  const [standard, setStandard] = useState<Record<string, number>>({ 60: 40, 90: 60, 120: 80 });
  const [pupils, setPupils] = useState<PupilPrices[]>([]);
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(true);

  async function load() {
    const d = await fetch("/api/pricing").then((r) => r.json());
    setStandard(d.standard || { 60: 40, 90: 60, 120: 80 });
    setPupils(d.pupils || []);
    setLoading(false);
  }
  useEffect(() => { load(); }, []);

  async function save(pupilId: string, duration: number, value: string) {
    const price = value === "" ? null : Number(value);
    if (price !== null && (Number.isNaN(price) || price < 0)) { setMessage("Enter a price in £, or leave it blank for the standard price."); return; }
    const res = await fetch("/api/pricing", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ pupilId, durationMinutes: duration, priceGbp: price }),
    });
    const data = await res.json();
    if (!res.ok) { setMessage(data.error || "Could not save price."); return; }
    setMessage("Price saved — that pupil will see it when they book.");
    load();
  }

  if (loading) return <p>Loading pricing…</p>;
  return (
    <div>
      <h1>Pupil pricing</h1>
      <p className="muted">Standard prices: 1 hour £{standard[60]}, 1.5 hours £{standard[90]}, 2 hours £{standard[120]}. Set a different price for an individual pupil below — leave it blank to use the standard price for that lesson length.</p>
      <p><Link href="/dashboard">← Back to dashboard</Link></p>
      {message && <p>{message}</p>}
      {pupils.length === 0 && <p className="card">No pupils yet.</p>}
      {pupils.map((p) => (
        <div key={p.id} className="card">
          <h2>{p.name} ({p.email})</h2>
          {[60, 90, 120].map((dur) => (
            <p key={dur}>
              <label>{dur === 60 ? "1 hour" : dur === 90 ? "1.5 hours" : "2 hours"} (£{standard[dur]} standard): £{" "}
                <input
                  type="number" min="0" step="1" style={{ width: 90 }}
                  defaultValue={p.prices[String(dur)]}
                  onBlur={(e) => { if (Number(e.target.value) !== p.prices[String(dur)]) save(p.id, dur, e.target.value); }}
                />{" "}
                <span className="muted">Leave blank for standard</span>
              </label>
            </p>
          ))}
        </div>
      ))}
    </div>
  );
}
