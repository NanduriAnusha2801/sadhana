import { PracticeProvider } from "@/client/practice";
import { Shell } from "@/components/shell";
import { getSnapshot } from "@/server/snapshot";
import { currentUserId } from "@/server/user";

export const dynamic = "force-dynamic";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const snapshot = await getSnapshot(await currentUserId());
  return (
    <PracticeProvider initial={snapshot}>
      <Shell>{children}</Shell>
    </PracticeProvider>
  );
}
