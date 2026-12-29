import { z } from "zod";
import { body, forUser } from "@/server/http";
import { resetToday } from "@/server/practice";

const input = z.object({ confirm: z.literal(true) });

export const POST = (request: Request) =>
  forUser(async (userId) => {
    await body(request, input);
    return resetToday(userId);
  });
