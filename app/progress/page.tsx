import { progress } from "../../lib/data";

// Progress changes after lessons, so render fresh on each request
// instead of being prerendered once at build time.
export const dynamic = "force-dynamic";

const labels = ["Not started", "Introduced", "Practising", "Ready for test"];

/**
 * Pupil progress page — PLACEHOLDER LAYOUT.
 *
 * Mark has a screenshot of how he wants this page to look; send it and
 * this page will be rebuilt to match it (colours, columns and wording).
 * Until then, this shows the same topics and levels from lib/data.ts,
 * with a simple 0–3 scale per topic.
 */
export default function ProgressPage() {
  return (
    <div>
      <h1>Your progress</h1>
      <p className="muted">Updated by your instructor after each lesson. This layout is a placeholder — it will be rebuilt to match Mark&apos;s screenshot when he shares it.</p>
      {progress.map((item) => (
        <div key={item.id} className="card">
          <h2>{item.topic}</h2>
          <div className="progress-bar"><div style={{ width: `${(item.level / 3) * 100}%` }} /></div>
          <p>{labels[item.level]} {item.note ? `— ${item.note}` : ""}</p>
        </div>
      ))}
    </div>
  );
}
