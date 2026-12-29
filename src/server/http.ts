import type { z } from "zod";
import { AppError } from "./errors";
import { currentUserId } from "./user";

const NO_STORE = { "Cache-Control": "no-store" };

export function json(data: unknown, status = 200) {
  return Response.json(data, { status, headers: NO_STORE });
}

export async function respond(work: () => Promise<unknown>): Promise<Response> {
  try {
    return json((await work()) ?? { ok: true });
  } catch (error) {
    if (error instanceof AppError) return json({ error: error.message }, error.status);
    console.error(error);
    return json({ error: "Something went wrong on the server. Your count is safe; try again in a moment." }, 500);
  }
}

/** Parses and validates a JSON body. */
export async function body<S extends z.ZodType>(request: Request, schema: S): Promise<z.output<S>> {
  // Requiring JSON means other sites' plain forms can't post here.
  if (!request.headers.get("content-type")?.includes("application/json")) throw new AppError("Send JSON.", 415);
  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    throw new AppError("The request body isn't valid JSON.");
  }
  const parsed = schema.safeParse(raw);
  if (!parsed.success) throw new AppError(parsed.error.issues[0]?.message ?? "Invalid input.", 422);
  return parsed.data;
}

export const forUser = (work: (userId: string) => Promise<unknown>) => respond(async () => work(await currentUserId()));
