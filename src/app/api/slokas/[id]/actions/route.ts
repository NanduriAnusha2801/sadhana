import { slokaAction } from "@/lib/schemas";
import { body, forUser } from "@/server/http";
import { actOnSloka } from "@/server/slokas";

/** Pause, resume, reset today, extend, restart or archive one sloka. */
export const POST = (request: Request, ctx: RouteContext<"/api/slokas/[id]/actions">) =>
  forUser(async (userId) => actOnSloka(userId, (await ctx.params).id, await body(request, slokaAction)));
