import { NextResponse } from "next/server";
import { generateAuthenticationOptions } from "@simplewebauthn/server";
import { rpFromRequest, saveChallenge } from "../../../../../lib/passkeys";
export async function POST(req: Request) {
  const { rpID } = rpFromRequest(req);
  const options = await generateAuthenticationOptions({ rpID, userVerification: "preferred" });
  const challengeId = `chal-${Date.now()}-${Math.random().toString(36).slice(2)}`;
  await saveChallenge(challengeId, null, options.challenge, "login");
  return NextResponse.json({ options, challengeId });
}
