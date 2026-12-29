import { PracticeProvider } from "@/client/practice";
import { Shell } from "@/components/shell";
import { db } from "@/server/db";
import { requirePageAccess } from "@/server/session";
import { getSnapshot } from "@/server/snapshot";

export const dynamic = "force-dynamic";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const { userId, session } = await requirePageAccess();
  const snapshot = await getSnapshot(userId, new Date(), db(), session);
  return (
    <PracticeProvider initial={snapshot}>
      <Shell>{children}</Shell>
    </PracticeProvider>
  );
}
