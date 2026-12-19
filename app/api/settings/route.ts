import { NextResponse } from "next/server";
import {
  getInstructorStatus,
  setInstructorStatus,
  getStandardPrices,
  setStandardPrices,
  getWelcomeMessage,
  setWelcomeMessage,
} from "../../../lib/data";
import type { InstructorStatus } from "../../../lib/types";

/**
 * GET /api/settings — the site's public settings: Mark's instructor
 * qualification (free lessons while training, trainee driving
 * instructor, or fully qualified ADI) and the standard lesson
 * prices. The home page, book page and settings page read this so
 * pupils always see the current status and prices.
 *
 * POST /api/settings — { instructorStatus?, prices? }.
 * - instructorStatus: "free" | "trainee" | "adi" — Mark moves this
 *   forward on the settings page as he qualifies.
 * - prices: { 60, 90, 120 } standard prices in whole £. The
 *   settings page only shows the price inputs when the status is
 *   trainee or adi (while lessons are free every price is £0).
 * NOTE (demo): like the progress and pricing routes, this does not
 * yet check that the caller is the instructor from a real Auth.js
 * session — see the production hardening list in the README.
 * In production, only the signed-in instructor may change these.
 */
export async function GET() {
  const [instructorStatus, prices, welcomeMessage] = await Promise.all([
    getInstructorStatus(),
    getStandardPrices(),
    getWelcomeMessage(),
  ]);
  return NextResponse.json({ instructorStatus, prices, welcomeMessage });
}

export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));
  const { instructorStatus, prices, welcomeMessage } = body as {
    instructorStatus?: unknown;
    prices?: Record<string, unknown>;
    welcomeMessage?: unknown;
  };

  if (instructorStatus !== undefined) {
    if (instructorStatus !== "free" && instructorStatus !== "trainee" && instructorStatus !== "adi") {
      return NextResponse.json(
        { error: "instructorStatus must be \"free\", \"trainee\" or \"adi\"." },
        { status: 400 },
      );
    }
    await setInstructorStatus(instructorStatus as InstructorStatus);
  }

  if (prices !== undefined) {
    const cleaned: Partial<Record<number, number>> = {};
    for (const duration of [60, 90, 120]) {
      const value = prices[String(duration)];
      if (value === undefined) continue;
      if (typeof value !== "number" || !Number.isFinite(value) || value < 0 || value > 500) {
        return NextResponse.json(
          { error: "Prices must be numbers in £ between 0 and 500." },
          { status: 400 },
        );
      }
      cleaned[duration] = Math.round(value);
    }
    if (Object.keys(cleaned).length === 0) {
      return NextResponse.json(
        { error: "No prices given — send prices for 60, 90 and/or 120 minutes." },
        { status: 400 },
      );
    }
    await setStandardPrices(cleaned);
  }

  if (welcomeMessage !== undefined) {
    if (typeof welcomeMessage !== "string" || welcomeMessage.length > 4000) {
      return NextResponse.json(
        { error: "Welcome message must be text of at most 4000 characters (blank switches it off)." },
        { status: 400 },
      );
    }
    await setWelcomeMessage(welcomeMessage);
  }

  const [status, savedPrices, savedWelcome] = await Promise.all([
    getInstructorStatus(),
    getStandardPrices(),
    getWelcomeMessage(),
  ]);
  return NextResponse.json({ instructorStatus: status, prices: savedPrices, welcomeMessage: savedWelcome });
}
