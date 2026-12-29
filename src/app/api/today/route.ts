import { forUser } from "@/server/http";
import { getSnapshot } from "@/server/snapshot";

export const dynamic = "force-dynamic";

export const GET = () => forUser((userId) => getSnapshot(userId));
