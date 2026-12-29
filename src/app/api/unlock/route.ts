import { z } from "zod";
import { passcodeAttempt } from "@/lib/schemas";
import { appUserId, unlock } from "@/server/auth";
import { body, respond } from "@/server/http";
import { clientAddress, setSessionCookie } from "@/server/session";

const input = z.object({ passcode: passcodeAttempt, recovery: z.boolean().default(false) });

export const POST = (request: Request) =>
  respond(async () => {
    const attempt = await body(request, input);
    await setSessionCookie(await unlock(await appUserId(), attempt, await clientAddress()));
  });
