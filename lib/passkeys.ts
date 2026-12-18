import { sql, ensureSchema } from "./db";
export function rpFromRequest(req: Request) {
  const host = req.headers.get("host") || "learn-to-pass-with-us.vercel.app";
  const rpID = host.split(":")[0];
  const proto = host.startsWith("localhost") ? "http" : "https";
  return { rpID, origin: `${proto}://${host}`, rpName: "Learn To Pass With Us" };
}
export async function saveChallenge(id: string, userId: string | null, challenge: string, kind: string) {
  await ensureSchema();
  await sql`DELETE FROM webauthn_challenges WHERE expires_at < now()`;
  await sql`INSERT INTO webauthn_challenges (id,user_id,challenge,kind,expires_at) VALUES (${id},${userId},${challenge},${kind},now()+interval '5 minutes')`;
}
export async function takeChallenge(id: string, kind: string) {
  await ensureSchema();
  const { rows } = await sql`DELETE FROM webauthn_challenges WHERE id=${id} AND kind=${kind} AND expires_at>now() RETURNING *`;
  return rows[0] as { user_id: string | null; challenge: string } | undefined;
}
export async function userPasskeys(userId: string) {
  await ensureSchema();
  const { rows } = await sql`SELECT * FROM passkeys WHERE user_id=${userId} ORDER BY created_at`;
  return rows as any[];
}
