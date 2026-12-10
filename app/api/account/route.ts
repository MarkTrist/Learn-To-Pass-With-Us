import { NextResponse } from "next/server";
import { deleteUser } from "../../../lib/data";

/**
 * DELETE /api/account — delete the signed-in user's account.
 * Demo: deletes the demo pupil. In production, take the user id from
 * the Auth.js session (never from the request body) and delete their
 * database record, future lessons and messages.
 */
export async function DELETE() {
  await deleteUser("pupil-1");
  return NextResponse.json({ deleted: true });
}
