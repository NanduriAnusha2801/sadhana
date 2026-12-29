import type { Metadata } from "next";
import { Chant } from "@/components/chant";

export const metadata: Metadata = { title: "Chant" };

export default function Page() {
  return <Chant />;
}
