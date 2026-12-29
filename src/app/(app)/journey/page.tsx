import type { Metadata } from "next";
import { History } from "@/components/history";
import { listArchivedJourneys } from "@/server/journeys";
import { currentUserId } from "@/server/user";

export const metadata: Metadata = { title: "Journey" };

export default async function Page() {
  return <History archived={await listArchivedJourneys(await currentUserId())} />;
}
