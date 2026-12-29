import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { SlokaPage } from "@/components/history";
import { requirePageAccess } from "@/server/session";
import { listHistory } from "@/server/slokas";

export const metadata: Metadata = { title: "Sloka" };

export default async function Page({ params }: PageProps<"/slokas/[id]">) {
  const { userId } = await requirePageAccess();
  const [history] = await listHistory(userId, (await params).id);
  if (!history) notFound();
  return <SlokaPage history={history} />;
}
