import { z } from "zod";
import { newPasscode, passcodeAttempt } from "@/lib/schemas";
import { removePasscode, setPasscode } from "@/server/auth";
import { db } from "@/server/db";
import { body, forUser } from "@/server/http";
import { clientAddress, setSessionCookie } from "@/server/session";
import { getSnapshot } from "@/server/snapshot";

/** Creates or changes the passcode. */
export const PUT = (request: Request) =>
  forUser(async (userId, session) => {
    const input = await body(request, z.object({ current: passcodeAttempt.optional(), next: newPasscode }));
    await setSessionCookie(await setPasscode(userId, input, session, await clientAddress()));
    return getSnapshot(userId, new Date(), db(), null);
  });

/** Turns protection off. */
export const DELETE = (request: Request) =>
  forUser(async (userId, session) => {
    const { current } = await body(request, z.object({ current: passcodeAttempt.optional() }));
    await removePasscode(userId, current, session, await clientAddress());
    return getSnapshot(userId, new Date(), db(), null);
  });
