import { forUser } from "@/server/http";
import { deleteArchivedJourney } from "@/server/slokas";

/** Deletes one earlier journey, never one in progress. */
export const DELETE = (_request: Request, ctx: RouteContext<"/api/history/[id]">) =>
  forUser(async (userId) => deleteArchivedJourney(userId, (await ctx.params).id));
