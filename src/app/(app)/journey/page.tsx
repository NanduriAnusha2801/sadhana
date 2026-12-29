import type { Metadata } from "next";
import { JourneyList } from "@/components/history";
import { requirePageAccess } from "@/server/session";
import { listHistory } from "@/server/slokas";

export const metadata: Metadata = { title: "Journey" };

export default async function Page() {
  return <JourneyList history={await listHistory((await requirePageAccess()).userId)} />;
}
