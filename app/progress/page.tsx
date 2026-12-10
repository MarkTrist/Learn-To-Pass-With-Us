import { getProgress, getUserById } from "../../lib/data";
import { PROGRESS_SECTIONS, levelLabel, sectionPercentage } from "../../lib/progress";
import ProgressClient from "../../components/ProgressClient";

// Progress changes after lessons, so render fresh on each request
// instead of being prerendered once at build time.
export const dynamic = "force-dynamic";

/**
 * Pupil progress page — rebuilt to match Mark's screenshots
 * (Nov 2026, pupil "Chloe Trist" in his old app): bright blue
 * header with the pupil's name, five sections (Basic Skills,
 * Junctions, Manoeuvres, Road Use, Other), each with a pale header
 * bar showing the section name, a percentage and a circular ring,
 * and a five-dot slider per topic (grey = not reached, orange =
 * in progress with a yellow dot on the current level, green =
 * Independent).
 *
 * Levels are stored in Postgres (progress table) and loaded here
 * server-side on every request. Instructors can tap a dot to set
 * a level (PATCH /api/progress, in ProgressClient); pupils see it
 * read-only. If the database is not reachable, the page shows a
 * clear message instead of failing.
 */
export default async function ProgressPage() {
  let pupilName = "Demo Pupil";
  let sections: { key: string; name: string; percentage: number; topics: { key: string; name: string; level: number; label: string; note?: string }[] }[] = [];
  let loadError = false;
  try {
    const pupil = await getUserById("pupil-1");
    if (pupil) pupilName = pupil.name;
    const rows = await getProgress("pupil-1");
    const byKey = new Map(rows.map((r) => [r.topicKey, r]));
    sections = PROGRESS_SECTIONS.map((section) => {
      const topics = section.topics.map((topic) => {
        const row = byKey.get(topic.key);
        const level = row?.level ?? 0;
        return { key: topic.key, name: topic.name, level, label: levelLabel(level), note: row?.note };
      });
      return { key: section.key, name: section.name, percentage: sectionPercentage(topics.map((t) => t.level)), topics };
    });
  } catch {
    loadError = true;
  }

  return <ProgressClient pupilName={pupilName} sections={sections} loadError={loadError} />;
}
