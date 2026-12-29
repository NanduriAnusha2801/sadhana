"use client";

import { usePractice } from "@/client/practice";
import { JourneyForm } from "./journey-form";

/** First visit: choose the practice before anything else is shown. */
export function Begin() {
  const { mutate, today } = usePractice();
  return (
    <div className="mx-auto max-w-xl">
      <h1 className="text-4xl sm:text-5xl">Begin your sadhana</h1>
      <p className="mt-3 mb-8 text-lg text-soft">Name your sloka and set your vow. You can change any of this later.</p>
      <JourneyForm from={null} startDate={today} submitLabel="Begin journey" onSubmit={async (input) => {
          await mutate("/api/journey", "POST", input);
          window.scrollTo(0, 0);
        }} />
    </div>
  );
}
