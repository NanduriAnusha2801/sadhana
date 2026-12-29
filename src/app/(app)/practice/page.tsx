import type { Metadata } from "next";
import { Practice } from "@/components/chant";

export const metadata: Metadata = { title: "Chant" };

export default function Page() {
  return <Practice />;
}
