"use client";

import { useState } from "react";
import { usePractice } from "@/client/practice";
import { addDays, formatDate } from "@/lib/dates";
import { JOURNEY_DEFAULTS } from "@/lib/defaults";
import { planInput, type PlanInput } from "@/lib/schemas";
import type { JourneyData } from "@/lib/types";
import { Field, Toggle } from "./form";

const whole = (s: string) => (s.trim() ? Number(s) : undefined);

/** State for a journey's start, length and target. Numbers stay text while typed. */
export function usePlan(from: JourneyData | null, startDate: string) {
  const [v, setV] = useState({
    totalDays: String(from?.totalDays ?? JOURNEY_DEFAULTS.totalDays),
    dailyTarget: String(from?.dailyTarget ?? JOURNEY_DEFAULTS.dailyTarget),
    startDate,
    allowExtra: from?.allowExtra ?? false,
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  /** The valid plan, or null after showing what is wrong. */
  const read = (): PlanInput | null => {
    const parsed = planInput.safeParse({ ...v, totalDays: whole(v.totalDays), dailyTarget: whole(v.dailyTarget) });
    const found: Record<string, string> = {};
    if (!parsed.success) for (const i of parsed.error.issues) found[String(i.path[0])] ??= i.message;
    setErrors(found);
    return parsed.success ? parsed.data : null;
  };
  return { v, set: (patch: Partial<typeof v>) => setV({ ...v, ...patch }), errors, read };
}

export function PlanFields({ plan }: { plan: ReturnType<typeof usePlan> }) {
  const { today } = usePractice();
  const { v, set, errors } = plan;
  const days = Number(v.totalDays);
  const ends = v.startDate && Number.isInteger(days) && days > 0 && days <= 366 ? addDays(v.startDate, days - 1) : null;
  return (
    <div className="space-y-5">
      <div className="grid gap-5 sm:grid-cols-2">
        <Field label="Number of days" error={errors.totalDays}>
          {(p) => <input {...p} className="field" type="number" inputMode="numeric" min={1} max={366} value={v.totalDays} onChange={(e) => set({ totalDays: e.target.value })} />}
        </Field>
        <Field label="Repetitions each day" error={errors.dailyTarget}>
          {(p) => <input {...p} className="field" type="number" inputMode="numeric" min={1} value={v.dailyTarget} onChange={(e) => set({ dailyTarget: e.target.value })} />}
        </Field>
      </div>
      <Field
        label="Start date"
        error={errors.startDate}
        hint={ends && `The last day will be ${formatDate(ends, { day: "numeric", month: "long", year: "numeric" })}.${v.startDate > today ? " Counting opens on the start date." : ""}`}
      >
        {(p) => <input {...p} className="field" type="date" value={v.startDate} onChange={(e) => set({ startDate: e.target.value })} />}
      </Field>
      <Toggle label="Keep counting past the target" hint="Off: counting stops when the day is complete." checked={v.allowExtra} onChange={(allowExtra) => set({ allowExtra })} />
    </div>
  );
}
