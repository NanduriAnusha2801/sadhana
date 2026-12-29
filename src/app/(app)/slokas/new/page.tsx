import type { Metadata } from "next";
import { SlokaForm } from "@/components/sloka-form";

export const metadata: Metadata = { title: "Add a sloka" };

export default function Page() {
  return (
    <div className="mx-auto max-w-4xl">
      <h1 className="mb-10 text-4xl sm:text-5xl">Add a sloka</h1>
      <SlokaForm />
    </div>
  );
}
