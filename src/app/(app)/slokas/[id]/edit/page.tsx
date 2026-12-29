import type { Metadata } from "next";
import { EditSloka } from "@/components/edit-sloka";

export const metadata: Metadata = { title: "Edit sloka" };

export default async function Page({ params }: PageProps<"/slokas/[id]/edit">) {
  return <EditSloka id={(await params).id} />;
}
