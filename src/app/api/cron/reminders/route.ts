import { AppError } from "@/server/errors";
import { respond } from "@/server/http";
import { safeEqual } from "@/server/passcode";
import { pushConfigured } from "@/server/push";
import { runReminders } from "@/server/reminders";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Hit by Vercel Cron or any external scheduler, with the bearer secret. */
const handler = (request: Request) =>
  respond(async () => {
    const secret = process.env.CRON_SECRET;
    if (!secret) throw new AppError("CRON_SECRET is not set.", 503);
    if (!safeEqual(request.headers.get("authorization") ?? "", `Bearer ${secret}`)) throw new AppError("Unauthorized", 401);
    if (!pushConfigured()) throw new AppError("VAPID keys are not set.", 503);
    return runReminders();
  });

export { handler as GET, handler as POST };
