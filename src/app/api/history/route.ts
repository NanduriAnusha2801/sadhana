import { forUser } from "@/server/http";
import { listHistory } from "@/server/slokas";

export const dynamic = "force-dynamic";

export const GET = (request: Request) =>
  forUser(async (userId) => ({ slokas: await listHistory(userId, new URL(request.url).searchParams.get("sloka") ?? undefined) }));
