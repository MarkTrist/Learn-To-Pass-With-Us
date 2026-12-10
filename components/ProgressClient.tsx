"use client";

import { useEffect, useState } from "react";
import { LEVEL_LABELS } from "../lib/progress";

export interface ProgressTopicView {
  key: string;
  name: string;
  level: number;
  label: string;
  note?: string;
}

export interface ProgressSectionView {
  key: string;
  name: string;
  percentage: number;
  topics: ProgressTopicView[];
}

/**
 * Interactive progress display (client half of /progress).
 *
 * Renders the sections/topics the server page loaded, with the
 * five-dot sliders from Mark's screenshots. Instructors can tap a
 * dot to set a level (PATCH /api/progress); pupils see it
 * read-only. Whether the viewer is an instructor comes from the
 * demo session in localStorage — the same session the login page
 * stores (see app/login/page.tsx).
 */
export default function ProgressClient({
  pupilId,
  instructorId,
  pupilName,
  sections: initialSections,
  loadError,
}: {
  pupilId: string;
  instructorId?: string;
  pupilName: string;
  sections: ProgressSectionView[];
  loadError: boolean;
}) {
  const [sections, setSections] = useState<ProgressSectionView[]>(initialSections);
  const [isInstructor, setIsInstructor] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    setSections(initialSections);
  }, [initialSections]);

  useEffect(() => {
    try {
      const session = JSON.parse(localStorage.getItem("ltpwu-demo-session") || "null");
      if (session?.role === "instructor") setIsInstructor(true);
    } catch {
      // No demo session — read-only view.
    }
  }, []);

  async function setLevel(sectionKey: string, topicKey: string, level: number) {
    if (!isInstructor) return;
    const previous = sections;
    setSections((cur) =>
      cur.map((s) =>
        s.key !== sectionKey
          ? s
          : {
              ...s,
              topics: s.topics.map((t) =>
                t.key === topicKey ? { ...t, level, label: LEVEL_LABELS[level] } : t,
              ),
            },
      ),
    );
    setMessage("");
    try {
      const res = await fetch("/api/progress", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pupilId, topicKey, level, instructorId: instructorId || "instructor-1" }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Could not save.");
      // Refresh percentages from the server (they are computed there).
      const fresh = await fetch(`/api/progress?pupilId=${encodeURIComponent(pupilId)}`).then((r) => r.json());
      if (fresh.sections) setSections(fresh.sections);
    } catch (err) {
      setSections(previous);
      setMessage(err instanceof Error ? err.message : "Could not save that level.");
    }
  }

  return (
    <div>
      <div className="progress-header">
        <h1>{pupilName}</h1>
        <p>Progress — updated by your instructor after each lesson.</p>
      </div>

      {loadError && <p className="card">Progress could not be loaded right now — the database is not reachable. Please try again in a moment.</p>}
      {message && <p>{message}</p>}
      {!isInstructor && !loadError && (
        <p className="muted">You are viewing this progress read-only. Log in as the instructor to update levels.</p>
      )}

      {sections.map((section) => (
        <div key={section.key}>
          <div className="progress-section-bar">
            <h2>{section.name}</h2>
            <span className="progress-section-pct">
              {section.percentage}%
              <svg className="progress-ring" viewBox="0 0 36 36" aria-label={`${section.percentage}%`}>
                <circle className="progress-ring-track" cx="18" cy="18" r="15.9155" />
                <circle
                  className="progress-ring-fill"
                  cx="18"
                  cy="18"
                  r="15.9155"
                  strokeDasharray={`${section.percentage} 100`}
                />
              </svg>
            </span>
          </div>
          {section.topics.map((topic) => (
            <div key={topic.key} className="progress-topic">
              <p className="progress-topic-name">{topic.name}</p>
              <p className="progress-topic-label">
                {topic.label}
                {topic.note ? ` — ${topic.note}` : ""}
              </p>
              <div className="progress-slider" aria-label={`${topic.name}: ${topic.label}`}>
                <div className="progress-slider-track" />
                <div
                  className={`progress-slider-fill${topic.level === 4 ? " complete" : ""}`}
                  style={{ width: `${(topic.level / 4) * 100}%` }}
                />
                <div className="progress-slider-dots">
                  {[0, 1, 2, 3, 4].map((dotLevel) => {
                    const reached = dotLevel < topic.level;
                    const current = dotLevel === topic.level && topic.level > 0;
                    const complete = topic.level === 4;
                    const cls = `progress-dot${reached ? " reached" : ""}${current ? " current" : ""}${complete ? " complete" : ""}`;
                    return isInstructor ? (
                      <button
                        key={dotLevel}
                        type="button"
                        className={cls}
                        aria-label={`Set ${topic.name} to ${LEVEL_LABELS[dotLevel]}`}
                        title={LEVEL_LABELS[dotLevel]}
                        onClick={() => setLevel(section.key, topic.key, dotLevel)}
                      />
                    ) : (
                      <span key={dotLevel} className={cls} />
                    );
                  })}
                </div>
              </div>
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}
