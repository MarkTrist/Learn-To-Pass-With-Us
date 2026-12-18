import { NextResponse } from "next/server";
import { generateRegistrationOptions } from "@simplewebauthn/server";
import { getUserById } from "../../../../../lib/data";
import { rpFromRequest, saveChallenge, userPasskeys } from "../../../../../lib/passkeys";
export async function POST(req: Request) {
  const { userId } = await req.json().catch(() => ({}));
  const user = userId ? await getUserById(userId) : undefined;
  if (!user) return NextResponse.json({ error: "Please log in first, then set up fingerprint login." }, { status: 401 });
  const { rpID, rpName } = rpFromRequest(req);
  const existing = await userPasskeys(user.id);
  const options = await generateRegistrationOptions({
    rpName, rpID, userName: user.email, userDisplayName: user.name,
    userID: user.id,
    attestationType: "none",
    excludeCredentials: existing.map((p: any) => ({ id: Buffer.from(p.credential_id, 'base64url'), type: 'public-key' as const, transports: p.transports ? JSON.parse(p.transports) : undefined })),
    authenticatorSelection: { residentKey: "preferred", userVerification: "preferred" },
  });
  const challengeId = `chal-${Date.now()}-${Math.random().toString(36).slice(2)}`;
  await saveChallenge(challengeId, user.id, options.challenge, "register");
  return NextResponse.json({ options, challengeId });
}
