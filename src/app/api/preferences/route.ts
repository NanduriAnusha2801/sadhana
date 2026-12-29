import { preferencesPatch } from "@/lib/schemas";
import { body, forUser } from "@/server/http";
import { updatePreferences } from "@/server/settings";

export const PATCH = (request: Request) =>
  forUser(async (userId) => updatePreferences(userId, await body(request, preferencesPatch)));
