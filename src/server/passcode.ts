import { createHmac, timingSafeEqual } from "node:crypto";

export const UNLOCK_COOKIE = "sadhana_unlock";

export const passcodeRequired = () => Boolean(process.env.APP_PASSCODE);

/** Cookie value proving the passcode was entered. Changes with the passcode. */
export const unlockToken = () => createHmac("sha256", process.env.APP_PASSCODE ?? "").update("sadhana-unlock-v1").digest("hex");

/** Constant-time comparison for any two strings. */
export function safeEqual(a: string, b: string) {
  const hash = (s: string) => createHmac("sha256", "compare").update(s).digest();
  return timingSafeEqual(hash(a), hash(b));
}
