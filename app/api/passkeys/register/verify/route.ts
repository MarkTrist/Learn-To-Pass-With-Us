import { NextResponse } from "next/server";
import { verifyRegistrationResponse } from "@simplewebauthn/server";
import { sql, ensureSchema } from "../../../../../lib/db";
import { rpFromRequest, takeChallenge } from "../../../../../lib/passkeys";
export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));
  const chal = body.challengeId ? await takeChallenge(body.challengeId, "register") : undefined;
  if (!chal?.user_id) return NextResponse.json({ error: "That setup timed out — please try again." }, { status: 400 });
  const { rpID, origin } = rpFromRequest(req);
  try {
    const verification = await verifyRegistrationResponse({
      response: body.response, expectedChallenge: chal.challenge,
      expectedOrigin: origin, expectedRPID: rpID,
    });
    if (!verification.verified || !verification.registrationInfo) throw new Error("not verified");
    const info = verification.registrationInfo;
    const cred = { id: Buffer.from(info.credentialID).toString("base64url"), publicKey: info.credentialPublicKey, counter: info.counter, transports: body.response?.response?.transports };
    await ensureSchema();
    await sql`INSERT INTO passkeys (id,user_id,credential_id,public_key,counter,transports,device_name)
      VALUES (${`pk-${Date.now()}`},${chal.user_id},${cred.id},${Buffer.from(cred.publicKey).toString("base64url")},${cred.counter},${JSON.stringify(cred.transports || [])},${String(body.deviceName || "This device").slice(0,80)})
      ON CONFLICT (credential_id) DO NOTHING`;
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ error: "Fingerprint setup didn't finish — you can still log in as normal and try again." }, { status: 400 });
  }
}
