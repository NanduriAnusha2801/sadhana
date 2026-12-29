import { z } from "zod";
import { updateSlokaInput } from "@/lib/schemas";
import { body, forUser } from "@/server/http";
import { deleteSloka, updateSloka } from "@/server/slokas";

type Context = RouteContext<"/api/slokas/[id]">;

export const PATCH = (request: Request, ctx: Context) =>
  forUser(async (userId) => updateSloka(userId, (await ctx.params).id, await body(request, updateSlokaInput)));

export const DELETE = (request: Request, ctx: Context) =>
  forUser(async (userId) => {
    await body(request, z.object({ confirm: z.literal(true) }));
    return deleteSloka(userId, (await ctx.params).id);
  });
