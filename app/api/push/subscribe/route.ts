import { NextResponse } from "next/server";
import { ensureSchema, sql } from "../../../../lib/db";
import { getUserById } from "../../../../lib/data";
import { isPushConfigured } from "../../../../lib/push";

/**
 * Push notification subscriptions (Dec 2026).
 * POST   { userId, subscription: { endpoint, keys: { p256dh, auth } } }
 * DELETE { userId, endpoint }
 * GET    ?userId=  -> { configured, subscribed }
 * Follows the site's existing demo-auth pattern (userId from the
 * client session, checked against the database).
 */

export async function GET(req: Request) {
  const userId = new URL(req.url).searchParams.get("userId") || "";
  let subscribed = false;
  if (userId) {
    try {
      await ensureSchema();
      const { rows } = await sql`
        SELECT 1 FROM push_subscriptions WHERE user_id = ${userId} LIMIT 1`;
      subscribed = rows.length > 0;
    } catch { /* table may not exist yet */ }
  }
  return NextResponse.json({ configured: isPushConfigured(), subscribed });
}

export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));
  const { userId, subscription } = body as {
    userId?: string;
    subscription?: { endpoint?: string; keys?: { p256dh?: string; auth?: string } };
  };
  if (!userId || !subscription?.endpoint || !subscription.keys?.p256dh || !subscription.keys?.auth) {
    return NextResponse.json({ error: "Missing subscription details." }, { status: 400 });
  }
  const user = await getUserById(userId).catch(() => undefined);
  if (!user) return NextResponse.json({ error: "Unknown user." }, { status: 404 });
  await ensureSchema();
  await sql`
    INSERT INTO push_subscriptions (id, user_id, endpoint, p256dh, auth)
    VALUES (${`push-${Date.now()}`}, ${userId}, ${subscription.endpoint},
            ${subscription.keys.p256dh}, ${subscription.keys.auth})
    ON CONFLICT (endpoint) DO UPDATE
      SET user_id = EXCLUDED.user_id, p256dh = EXCLUDED.p256dh, auth = EXCLUDED.auth`;
  return NextResponse.json({ ok: true });
}

export async function DELETE(req: Request) {
  const body = await req.json().catch(() => ({}));
  const { userId, endpoint } = body as { userId?: string; endpoint?: string };
  if (!userId || !endpoint) {
    return NextResponse.json({ error: "Missing details." }, { status: 400 });
  }
  await ensureSchema();
  await sql`
    DELETE FROM push_subscriptions WHERE user_id = ${userId} AND endpoint = ${endpoint}`;
  return NextResponse.json({ ok: true });
}
