import { z } from "zod";
import { autoLock } from "@/lib/schemas";
import { setAutoLock } from "@/server/auth";
import { body, forUser } from "@/server/http";
import { getSnapshot } from "@/server/snapshot";

export const PATCH = (request: Request) =>
  forUser(async (userId) => {
    await setAutoLock(userId, (await body(request, z.object({ autoLockMinutes: autoLock }))).autoLockMinutes);
    return getSnapshot(userId);
  });
