import { dayInfoForDate, getWorkShifts } from "./availability";
import { getOpenDays } from "./data";
import { ensureSchema, sql } from "./db";
import { notifyOpenedDaySlotOpened } from "./slot-alerts";

/**
 * Rota watch (Dec 2026) — slot alerts for shifts appearing in
 * Connecteam. Since 2026-12-23 a day with nothing in Connecteam
 * is blocked, and entering a shift frees slots around it. Mark
 * asked for pupils to hear when slots open up, so the daily
 * lesson-reminders cron also runs this check (no extra Vercel
 * cron needed — Hobby allows few, and daily is plenty here).
 *
 * How it avoids alerting on the window rolling forward: it
 * records every bookable Connecteam day (shift or rest entry)
 * for the next 60 days in known_rota_days. A day is only
 * alerted when it is FIRST seen while already inside the
 * 14-day booking window — i.e. Mark entered it recently. Days
 * entered weeks ahead are recorded long before they enter the
 * window, so they never alert. The very first run only records
 * a baseline and alerts nobody.
 */

const LOOKAHEAD_DAYS = 60;
const BOOKING_WINDOW_DAYS = 14;

function londonToday(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/London" }).format(new Date());
}

function dateAddDays(iso: string, days: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export async function checkRotaChanges(): Promise<{ baselined: boolean; newDays: string[]; alertedDays: string[] }> {
  await ensureSchema();
  const today = londonToday();
  const lastDate = dateAddDays(today, LOOKAHEAD_DAYS - 1);
  const windowEnd = dateAddDays(today, BOOKING_WINDOW_DAYS - 1);

  // If Connecteam cannot be read, do nothing — recording a
  // partial picture could suppress a real alert later.
  const entries = await getWorkShifts(today, lastDate);
  const openDates = new Set((await getOpenDays()).map((o) => o.date));

  const bookableDays: string[] = [];
  for (let d = 0; d < LOOKAHEAD_DAYS; d++) {
    const date = dateAddDays(today, d);
    const info = dayInfoForDate(date, entries, openDates);
    // Only Connecteam-driven days: a day Mark marked open alerts
    // through the open-days route when he marks it, not here.
    if (info.hasShift || info.isRestDay || info.isBankHoliday) bookableDays.push(date);
  }

  const { rows: baselineRows } = await sql`
    SELECT 1 FROM site_settings WHERE key = 'rota_watch_baselined'`;
  const baselined = baselineRows.length === 0;

  const newDays: string[] = [];
  for (const date of bookableDays) {
    const { rowCount } = await sql`
      INSERT INTO known_rota_days (date) VALUES (${date})
      ON CONFLICT (date) DO NOTHING`;
    if ((rowCount ?? 0) > 0) newDays.push(date);
  }

  if (baselined) {
    await sql`
      INSERT INTO site_settings (key, value, updated_at)
      VALUES ('rota_watch_baselined', '1', now())
      ON CONFLICT (key) DO NOTHING`;
    return { baselined: true, newDays, alertedDays: [] };
  }

  const alertedDays: string[] = [];
  for (const date of newDays) {
    if (date <= windowEnd) {
      await notifyOpenedDaySlotOpened(date).catch(() => undefined);
      alertedDays.push(date);
    }
  }
  return { baselined: false, newDays, alertedDays };
}
