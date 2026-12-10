/**
 * Pupil progress — sections, topics and the 0–4 level scale.
 *
 * This mirrors the layout Mark uses in his current progress app
 * (screenshots in ~/workspace/user/files/progress-screenshots/,
 * pupil "Chloe Trist", Nov 2026): five sections, 34 topics, and a
 * five-dot slider per topic.
 *
 * Level scale:
 *   0 — Not started
 *   1 — Under Full Instruction
 *   2 — Prompted
 *   3 — Seldom Prompted
 *   4 — Independent
 *
 * Section percentage (inferred from the screenshots — the numbers
 * below were checked against them: Basic Skills 83%, Junctions 60%,
 * Manoeuvres 0%, Road Use 62%, Other 0%):
 *   round(100 * sum(value) / (5 * topicCount))
 * where value = 0 for "Not started" and level + 1 otherwise
 * (so Under Full Instruction = 2, Prompted = 3, Seldom Prompted = 4,
 * Independent = 5). A topic that has been started always counts
 * something; a topic not started counts nothing.
 */

export const LEVEL_LABELS = [
  "Not started",
  "Under Full Instruction",
  "Prompted",
  "Seldom Prompted",
  "Independent",
] as const;

export interface ProgressTopic {
  /** Stable key stored in the database (progress.topic_key). */
  key: string;
  name: string;
}

export interface ProgressSection {
  key: string;
  name: string;
  topics: ProgressTopic[];
}

export const PROGRESS_SECTIONS: ProgressSection[] = [
  {
    key: "basic-skills",
    name: "Basic Skills",
    topics: [
      { key: "cockpit-drill-safety-checks", name: "Cockpit Drill & Safety Checks" },
      { key: "move-off-safely", name: "Move Off Safely" },
      { key: "stop-safely", name: "Stop Safely" },
      { key: "changing-gear", name: "Changing Gear" },
      { key: "mspsl-routine", name: "MSPSL Routine" },
      { key: "steering", name: "Steering" },
      { key: "clutch-control", name: "Clutch Control" },
    ],
  },
  {
    key: "junctions",
    name: "Junctions",
    topics: [
      { key: "turn-left-emerge-left", name: "Turn Left / Emerge Left" },
      { key: "turn-right-emerge-right", name: "Turn Right / Emerge Right" },
      { key: "crossroads", name: "Crossroads" },
      { key: "approaching", name: "Approaching" },
      { key: "roundabouts", name: "Roundabouts" },
      { key: "traffic-lights", name: "Traffic Lights" },
    ],
  },
  {
    key: "manoeuvres",
    name: "Manoeuvres",
    topics: [
      { key: "turn-in-the-road", name: "Turn In The Road" },
      { key: "pull-up-on-the-right", name: "Pull Up On The Right" },
      { key: "left-reverse", name: "Left Reverse" },
      { key: "reverse-parallel-park", name: "Reverse Parallel Park" },
      { key: "bay-park-forward", name: "Bay Park Forward" },
      { key: "emergency-stop", name: "Emergency Stop" },
      { key: "bay-park-reverse", name: "Bay Park Reverse" },
    ],
  },
  {
    key: "road-use",
    name: "Road Use",
    topics: [
      { key: "anticipation-of-hazards", name: "Anticipation Of Hazards" },
      { key: "following-distance", name: "Following Distance" },
      { key: "overtaking-lada", name: "Overtaking / LADA" },
      { key: "join-leave-dual-carriageway", name: "Join / Leave Dual Carriageway" },
      { key: "rural-roads", name: "Rural Roads" },
      { key: "pedestrian-crossings", name: "Pedestrian Crossings" },
      { key: "clearance-of-obstructions", name: "Clearance of Obstructions" },
      { key: "traffic-lane-position", name: "Traffic Lane Position" },
      { key: "meeting-traffic", name: "Meeting Traffic" },
      { key: "use-of-speed", name: "Use of Speed" },
    ],
  },
  {
    key: "other",
    name: "Other",
    topics: [
      { key: "show-me-tell-me-questions", name: "Show Me Tell Me Questions" },
      { key: "show-me-on-the-move", name: "Show Me On The Move" },
      { key: "sat-nav-drive", name: "Sat Nav Drive" },
      { key: "dual-carriageway", name: "Dual Carriageway" },
    ],
  },
];

/** Flat list of every topic key, in section order. */
export const ALL_PROGRESS_TOPIC_KEYS: string[] = PROGRESS_SECTIONS.flatMap((s) =>
  s.topics.map((t) => t.key),
);

/** topicKey -> display name. */
export const PROGRESS_TOPIC_NAMES: Record<string, string> = Object.fromEntries(
  PROGRESS_SECTIONS.flatMap((s) => s.topics.map((t) => [t.key, t.name])),
);

/** topicKey -> section key. */
export const PROGRESS_TOPIC_SECTIONS: Record<string, string> = Object.fromEntries(
  PROGRESS_SECTIONS.flatMap((s) => s.topics.map((t) => [t.key, s.key])),
);

/** Label for a level, e.g. levelLabel(2) === "Prompted". */
export function levelLabel(level: number): string {
  return LEVEL_LABELS[Math.max(0, Math.min(4, level))] ?? "Not started";
}

/** A level's contribution to a section percentage (0 if not started, else level + 1). */
export function levelValue(level: number): number {
  return level <= 0 ? 0 : level + 1;
}

/**
 * Section percentage from the levels of its topics — the formula
 * inferred from Mark's screenshots (see header comment).
 */
export function sectionPercentage(levels: number[]): number {
  if (levels.length === 0) return 0;
  const total = levels.reduce((sum, l) => sum + levelValue(l), 0);
  return Math.round((100 * total) / (5 * levels.length));
}

/**
 * Demo seed levels for the demo pupil (pupil-1), taken from the
 * screenshots of Chloe's progress — same levels, demo pupil.
 * Basic Skills 4,4,4,3,2,2,3 · Junctions all 2 · Manoeuvres all 0 ·
 * Road Use 2,3,1,2,2,3,2,1,2,3 · Other all 0.
 * Gives section percentages 83 / 60 / 0 / 62 / 0, matching the app.
 */
export const SEED_PROGRESS_LEVELS: Record<string, number> = {
  "cockpit-drill-safety-checks": 4,
  "move-off-safely": 4,
  "stop-safely": 4,
  "changing-gear": 3,
  "mspsl-routine": 2,
  steering: 2,
  "clutch-control": 3,
  "turn-left-emerge-left": 2,
  "turn-right-emerge-right": 2,
  crossroads: 2,
  approaching: 2,
  roundabouts: 2,
  "traffic-lights": 2,
  "turn-in-the-road": 0,
  "pull-up-on-the-right": 0,
  "left-reverse": 0,
  "reverse-parallel-park": 0,
  "bay-park-forward": 0,
  "emergency-stop": 0,
  "bay-park-reverse": 0,
  "anticipation-of-hazards": 2,
  "following-distance": 3,
  "overtaking-lada": 1,
  "join-leave-dual-carriageway": 2,
  "rural-roads": 2,
  "pedestrian-crossings": 3,
  "clearance-of-obstructions": 2,
  "traffic-lane-position": 1,
  "meeting-traffic": 2,
  "use-of-speed": 3,
  "show-me-tell-me-questions": 0,
  "show-me-on-the-move": 0,
  "sat-nav-drive": 0,
  "dual-carriageway": 0,
};
