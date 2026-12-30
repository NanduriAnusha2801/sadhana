"use client";

import { Plus } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { useFlag } from "@/client/flag";
import { STARTED_KEY, usePractice } from "@/client/practice";
import { Diya } from "./diya";
import { PasscodeForm } from "./security";
import { SlokaForm } from "./sloka-form";

/** First visit: an optional passcode, then the first sloka. Later: an empty state. */
export function Begin() {
  const { security } = usePractice();
  const [skipped, setSkipped] = useState(false);
  const [started] = useFlag(STARTED_KEY);
  if (started)
    return (
      <div className="mx-auto max-w-md pt-6 text-center">
        <Diya className="mx-auto w-44" />
        <h1 className="mt-6 text-4xl">No slokas in practice</h1>
        <p className="mt-3 mb-8 text-lg text-soft">Add one to begin a new sadhana. Archived slokas are kept under Journey.</p>
        <Link href="/slokas/new" className="btn btn-main min-h-14 px-10 text-lg">
          <Plus size={20} aria-hidden /> Add Sloka
        </Link>
      </div>
    );
  if (!security.passcodeSet && !skipped)
    return (
      <div className="mx-auto max-w-md">
        <h1 className="text-4xl sm:text-5xl">Welcome to Sadhana</h1>
        <p className="mt-3 mb-8 text-lg text-soft">First, choose a passcode to keep your practice private.</p>
        <PasscodeForm submitLabel="Create passcode" />
        <button className="btn mt-3 text-soft hover:text-ink" onClick={() => setSkipped(true)}>
          Set up later
        </button>
      </div>
    );
  return (
    <div className="mx-auto max-w-4xl">
      <h1 className="text-4xl sm:text-5xl">Begin your sadhana</h1>
      <p className="mt-3 mb-10 text-lg text-soft">Name your sloka and set your vow. You can change any of this later, and add more slokas alongside it.</p>
      <SlokaForm onSaved={() => window.scrollTo(0, 0)} />
    </div>
  );
}
