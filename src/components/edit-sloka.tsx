"use client";

import Link from "next/link";
import { usePractice } from "@/client/practice";
import { SlokaForm } from "./sloka-form";

export function EditSloka({ id }: { id: string }) {
  const sloka = usePractice().slokas.find((s) => s.id === id);
  if (!sloka)
    return (
      <div className="space-y-5">
        <h1 className="text-4xl">This sloka isn&apos;t in practice</h1>
        <p className="text-lg text-soft">It may have been archived or deleted. Archived slokas can be begun again from Journey.</p>
        <Link href="/journey" className="btn btn-main">
          Open Journey
        </Link>
      </div>
    );
  return (
    <div className="mx-auto max-w-4xl">
      <h1 className="mb-10 text-4xl break-words sm:text-5xl">Edit {sloka.name}</h1>
      <SlokaForm key={sloka.journey.id} sloka={sloka} />
    </div>
  );
}
