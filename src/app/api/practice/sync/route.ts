import { syncInput } from "@/lib/schemas";
import { body, forUser } from "@/server/http";
import { syncOps } from "@/server/practice";

/** Increment, quick-add and undo, live or replayed after being offline. */
export const POST = (request: Request) =>
  forUser(async (userId) => syncOps(userId, (await body(request, syncInput)).ops));
