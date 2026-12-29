import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { appUserId, checkAccess } from "./auth";
import { AppError } from "./errors";

const COOKIE = "sadhana_session";

export const sessionToken = async () => (await cookies()).get(COOKIE)?.value ?? null;

export async function setSessionCookie(token: string) {
  const h = await headers();
  const https = (h.get("x-forwarded-proto") ?? "").startsWith("https");
  (await cookies()).set(COOKIE, token, {
    httpOnly: true,
    // Always on when deployed; plain http only happens on localhost.
    secure: https || Boolean(process.env.VERCEL),
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24 * 180,
  });
}

export const clearSessionCookie = async () => void (await cookies()).delete(COOKIE);

/** Vercel sets this header itself, so visitors can't forge it there. */
export async function clientAddress() {
  const h = await headers();
  return h.get("x-real-ip") ?? h.get("x-forwarded-for")?.split(",")[0].trim() ?? "direct";
}

export async function currentAccess() {
  const userId = await appUserId();
  return { userId, access: await checkAccess(userId, await sessionToken()) };
}

/** For API routes: 401 when locked. */
export async function requireAccess() {
  const { userId, access } = await currentAccess();
  if (!access.ok) throw new AppError("Locked. Enter your passcode to continue.", 401);
  return { userId, session: access.session };
}

/** For pages: goes to the lock screen when locked. */
export async function requirePageAccess() {
  const { userId, access } = await currentAccess();
  if (!access.ok) redirect("/unlock");
  return { userId, session: access.session };
}
