import { NextResponse, type NextRequest } from "next/server";
import { passcodeRequired, safeEqual, UNLOCK_COOKIE, unlockToken } from "@/server/passcode";

/** The lock: required on Vercel, optional locally. With APP_PASSCODE set, everything needs the unlock cookie. */
export function proxy(request: NextRequest) {
  if (!passcodeRequired()) {
    // Fail closed: a public deployment without a passcode serves nothing.
    if (process.env.VERCEL) return new NextResponse("Set APP_PASSCODE in Vercel and redeploy to use Sadhana.", { status: 503 });
    return NextResponse.next();
  }
  const cookie = request.cookies.get(UNLOCK_COOKIE)?.value ?? "";
  if (safeEqual(cookie, unlockToken())) return NextResponse.next();
  if (request.nextUrl.pathname.startsWith("/api/"))
    return NextResponse.json({ error: "Locked. Enter your passcode again." }, { status: 401 });
  return NextResponse.redirect(new URL("/unlock", request.url));
}

export const config = {
  // The cron route carries its own secret; the rest are public assets.
  matcher: ["/((?!_next/|unlock|api/unlock|api/cron/|sw\\.js|manifest\\.webmanifest|icons/|beads/|favicon\\.ico).*)"],
};
