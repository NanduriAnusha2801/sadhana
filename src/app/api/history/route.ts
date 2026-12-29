import { forUser } from "@/server/http";
import { listArchivedJourneys } from "@/server/journeys";
import { getSnapshot } from "@/server/snapshot";

export const dynamic = "force-dynamic";

export const GET = () =>
  forUser(async (userId) => ({
    current: (await getSnapshot(userId)).journey,
    archived: await listArchivedJourneys(userId),
  }));
