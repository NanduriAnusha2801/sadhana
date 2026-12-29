import type { User } from "@/generated/prisma/client";
import { db, type Tx } from "./db";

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
