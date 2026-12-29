import type { z } from "zod";
import type { preferencesPatch, reminderInput } from "@/lib/schemas";
import { getSnapshot } from "./snapshot";
import { withUserLock } from "./user";

export function updatePreferences(userId: string, patch: z.output<typeof preferencesPatch>) {
  return withUserLock(userId, async (tx) => {
    await tx.user.update({ where: { id: userId }, data: patch });
    return getSnapshot(userId, new Date(), tx);
  });
}

export function updateReminders(userId: string, input: z.output<typeof reminderInput>) {
  return withUserLock(userId, async (tx) => {
    await tx.reminderSettings.upsert({ where: { userId }, create: { userId, ...input }, update: input });
    return getSnapshot(userId, new Date(), tx);
  });
}
