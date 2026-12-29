import { forUser } from "@/server/http";
import { deleteArchivedJourney, listArchivedJourneys } from "@/server/journeys";

export const DELETE = (_request: Request, ctx: RouteContext<"/api/history/[id]">) =>
  forUser(async (userId) => {
    await deleteArchivedJourney(userId, (await ctx.params).id);
    return { archived: await listArchivedJourneys(userId) };
  });
