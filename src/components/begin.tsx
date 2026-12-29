"use client";

import { useState } from "react";
import { usePractice } from "@/client/practice";
import { PasscodeForm } from "./security";
import { SlokaForm } from "./sloka-form";

/** First visit: an optional passcode, then the first sloka. */
export function Begin() {
  const { security } = usePractice();
  const [skipped, setSkipped] = useState(false);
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
