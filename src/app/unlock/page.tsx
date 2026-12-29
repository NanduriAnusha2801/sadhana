import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { UnlockPage } from "@/components/lock";
import { currentAccess } from "@/server/session";

export const metadata: Metadata = { title: "Unlock" };
export const dynamic = "force-dynamic";

export default async function Page() {
  const { access } = await currentAccess();
  if (access.ok) redirect("/");
  return <UnlockPage mode={access.mode} numeric={access.numeric} />;
}
