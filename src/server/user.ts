import type { User } from "@/generated/prisma/client";
import { db, type Tx } from "./db";

const LOCAL_USER_KEY = "local";

/**
 * Who is making this request. Single-user for now; to add accounts, resolve
 * the key from the session here. Nothing else assumes one user.
 */
export async function currentUserId(): Promise<string> {
  const key = LOCAL_USER_KEY;
  const found = await db().user.findUnique({ where: { key }, select: { id: true } });
  if (found) return found.id;
  // skipDuplicates: two first-ever requests may race here.
  await db().user.createMany({ data: [{ key }], skipDuplicates: true });
  const user = await db().user.findUniqueOrThrow({ where: { key }, select: { id: true } });
  await db().reminderSettings.createMany({ data: [{ userId: user.id }], skipDuplicates: true });
  return user.id;
}

/**
 * Every write runs behind this row lock, so taps, undo, resets and target
 * changes from any number of tabs or devices are applied one at a time.
 */
export function withUserLock<T>(userId: string, work: (tx: Tx, user: User) => Promise<T>): Promise<T> {
  return db().$transaction(async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${userId} FOR UPDATE`;
    const user = await tx.user.findUniqueOrThrow({ where: { id: userId } });
    return work(tx, user);
  });
}
