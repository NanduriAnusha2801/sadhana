import { createSlokaInput } from "@/lib/schemas";
import { body, forUser } from "@/server/http";
import { createSloka } from "@/server/slokas";

export const POST = (request: Request) => forUser(async (userId) => createSloka(userId, await body(request, createSlokaInput)));
