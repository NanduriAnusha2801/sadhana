import { NextResponse } from "next/server";

/**
 * Fail closed: a public deployment without a recovery key serves nothing.
 * Access itself is checked against the database, in src/server/session.ts.
 */
export function proxy() {
  if (process.env.VERCEL && !process.env.APP_PASSCODE)
    return new NextResponse("Set APP_PASSCODE in Vercel and redeploy to use Sadhana.", { status: 503 });
  return NextResponse.next();
}

export const config = { matcher: ["/((?!_next/|icons/|beads/).*)"] };
