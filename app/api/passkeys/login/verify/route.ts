import { NextResponse } from "next/server";
import { verifyAuthenticationResponse } from "@simplewebauthn/server";
import { sql, ensureSchema } from "../../../../../lib/db";
import { getUserById } from "../../../../../lib/data";
import { rpFromRequest, takeChallenge } from "../../../../../lib/passkeys";
export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));
  const chal = body.challengeId ? await takeChallenge(body.challengeId, "login") : undefined;
  if (!chal) return NextResponse.json({ error: "That login timed out — please try again." }, { status: 400 });
  await ensureSchema();
  const credId = body.response?.id;
  const { rows } = await sql`SELECT * FROM passkeys WHERE credential_id=${credId}`;
  const pk = rows[0] as any;
  if (!pk) return NextResponse.json({ error: "No fingerprint login set up for this device yet — log in normally first, then set it up in Settings." }, { status: 404 });
  const { rpID, origin } = rpFromRequest(req);
  try {
    const verification = await verifyAuthenticationResponse({
      response: body.response, expectedChallenge: chal.challenge,
      expectedOrigin: origin, expectedRPID: rpID,
      authenticator: { credentialID: Buffer.from(pk.credential_id, 'base64url'), credentialPublicKey: Buffer.from(pk.public_key, 'base64url'), counter: Number(pk.counter), transports: pk.transports ? JSON.parse(pk.transports) : undefined },
    });
    if (!verification.verified) throw new Error("not verified");
    await sql`UPDATE passkeys SET counter=${verification.authenticationInfo.newCounter} WHERE id=${pk.id}`;
    const user = await getUserById(pk.user_id);
    if (!user) throw new Error("no user");
    return NextResponse.json({ user: { id: user.id, name: user.name, email: user.email, role: user.role, termsAcceptedAt: user.termsAcceptedAt ?? null } });
  } catch {
    return NextResponse.json({ error: "Fingerprint login didn't work — please log in with email or Google instead." }, { status: 400 });
  }
}
