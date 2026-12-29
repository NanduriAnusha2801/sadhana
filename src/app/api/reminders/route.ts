import { reminderInput } from "@/lib/schemas";
import { body, forUser } from "@/server/http";
import { updateReminders } from "@/server/settings";

export const PUT = (request: Request) =>
  forUser(async (userId) => updateReminders(userId, await body(request, reminderInput)));
