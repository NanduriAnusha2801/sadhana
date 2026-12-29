import { endSession } from "@/server/auth";
import { respond } from "@/server/http";
import { clearSessionCookie, sessionToken } from "@/server/session";

/** Works while locked too: it can only ever end this device's own session. */
export const POST = () =>
  respond(async () => {
    await endSession(await sessionToken());
    await clearSessionCookie();
  });
