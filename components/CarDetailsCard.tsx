"use client";
import { useEffect, useState } from "react";
import { readSession, SESSION_CHANGED_EVENT } from "../lib/client-session";

interface CarDetails { makeModel: string; colour: string; year: string; transmission: string; registration: string; modifications: string; supervisor: string; }

/** Tuition car details pupils need for temporary learner insurance.
 *  Signed-in only: renders nothing until the API confirms the user. */
export default function CarDetailsCard() {
  const [car, setCar] = useState<CarDetails | null>(null);
  const [copied, setCopied] = useState("");
  useEffect(() => {
    let stopped = false;
    const load = () => {
      const s = readSession();
      if (!s?.id) { setCar(null); return; }
      fetch(`/api/car-details?userId=${encodeURIComponent(s.id)}`)
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => { if (!stopped) setCar(d?.carDetails || null); })
        .catch(() => {});
    };
    load();
    window.addEventListener(SESSION_CHANGED_EVENT, load);
    return () => { stopped = true; window.removeEventListener(SESSION_CHANGED_EVENT, load); };
  }, []);
  if (!car) return null;
  async function copyReg() {
    try { await navigator.clipboard.writeText(car!.registration); setCopied("Registration copied ✓"); }
    catch { setCopied(`Copy this registration: ${car!.registration}`); }
  }
  return (
    <div className="card" style={{ margin: "12px 0", padding: 12 }}>
      <strong>🚗 Tuition car details — for your temporary learner insurance</strong>
      <p style={{ margin: "8px 0" }}>
        {car.colour} {car.year} {car.makeModel}, {car.transmission.toLowerCase()}<br />
        Registration: <strong style={{ fontSize: "1.15em", letterSpacing: 1 }}>{car.registration}</strong>{" "}
        <button type="button" className="secondary" onClick={copyReg}>Copy registration</button>
        {copied && <> {copied}</>}
      </p>
      <p className="muted" style={{ margin: "6px 0" }}><strong>Modifications:</strong> {car.modifications}</p>
      <p className="muted" style={{ margin: "6px 0" }}><strong>Supervising driver:</strong> {car.supervisor}</p>
      <p className="muted" style={{ margin: "6px 0" }}>
        ⚠️ Many temporary learner insurers <strong>exclude modified cars</strong> — declare the modifications above and
        check the insurer accepts this car <strong>before</strong> you buy. Bring proof of cover to every lesson:
        no valid cover, no lesson.
      </p>
    </div>
  );
}
