import { cookies } from "next/headers";
import { z } from "zod";
import { AppError } from "@/server/errors";
import { body, respond } from "@/server/http";
import { passcodeRequired, safeEqual, UNLOCK_COOKIE, unlockToken } from "@/server/passcode";

const input = z.object({ passcode: z.string().max(200) });

export const POST = (request: Request) =>
  respond(async () => {
    const { passcode } = await body(request, input);
    if (!passcodeRequired()) return;
    if (!safeEqual(passcode, process.env.APP_PASSCODE!)) {
      await new Promise((r) => setTimeout(r, 1000)); // slows guessing
      throw new AppError("That passcode isn't right.", 401);
    }
    (await cookies()).set(UNLOCK_COOKIE, unlockToken(), {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production" && !new URL(request.url).hostname.match(/^(localhost|127\.0\.0\.1)$/),
      sameSite: "lax",
      path: "/",
      maxAge: 60 * 60 * 24 * 365,
    });
  });
