"use client";

import { useState } from "react";
import { usePractice } from "@/client/practice";
import { addDays, formatDate } from "@/lib/dates";
import { JOURNEY_DEFAULTS } from "@/lib/defaults";
import { journeyInput, type JourneyInput } from "@/lib/schemas";
import type { JourneyData } from "@/lib/types";
import { Field, Toggle } from "./form";

export const SCRIPT_LANG = { TELUGU: "te", SANSKRIT: "sa", ENGLISH: "en" } as const;

/** Fields shared by starting, editing and resetting a journey. */
export function JourneyForm({
  from,
  startDate,
  submitLabel,
  onSubmit,
}: {
  from: JourneyData | null;
  startDate: string;
  submitLabel: string;
  onSubmit: (input: JourneyInput) => Promise<unknown>;
}) {
  const { today } = usePractice();
  const [v, setV] = useState({
    slokaName: from?.slokaName ?? "",
    slokaText: from?.slokaText ?? "",
    slokaScript: from?.slokaScript ?? ("SANSKRIT" as const),
    totalDays: String(from?.totalDays ?? JOURNEY_DEFAULTS.totalDays),
    dailyTarget: String(from?.dailyTarget ?? JOURNEY_DEFAULTS.dailyTarget),
    startDate,
    allowExtra: from?.allowExtra ?? false,
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [state, setState] = useState<"idle" | "busy" | "done">("idle");
  const set = (patch: Partial<typeof v>) => {
    setV({ ...v, ...patch });
    setState("idle");
  };

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const whole = (s: string) => (s.trim() ? Number(s) : undefined);
    const parsed = journeyInput.safeParse({ ...v, totalDays: whole(v.totalDays), dailyTarget: whole(v.dailyTarget) });
    if (!parsed.success) {
      const found: Record<string, string> = {};
      for (const i of parsed.error.issues) found[String(i.path[0])] ??= i.message;
      return setErrors(found);
    }
    setErrors({});
    setState("busy");
    try {
      await onSubmit(parsed.data);
      setState("done");
    } catch (error) {
      setErrors({ form: (error as Error).message });
      setState("idle");
    }
  }

  const days = Number(v.totalDays);
  const ends = v.startDate && Number.isInteger(days) && days > 0 && days <= 366 ? addDays(v.startDate, days - 1) : null;
  return (
    <form onSubmit={submit} className="space-y-5" noValidate>
      <Field label="Sloka name" error={errors.slokaName}>
        {(p) => <input {...p} className="field" value={v.slokaName} maxLength={120} onChange={(e) => set({ slokaName: e.target.value })} />}
      </Field>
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
      <div className="grid gap-5 sm:grid-cols-[1fr_12rem] sm:items-start">
        <Field label="Sloka text (optional)" error={errors.slokaText} hint="Shown beneath the mala while you chant.">
          {(p) => (
            <textarea {...p} className="field min-h-28 font-display text-lg leading-relaxed" lang={SCRIPT_LANG[v.slokaScript]} value={v.slokaText} onChange={(e) => set({ slokaText: e.target.value })} />
          )}
        </Field>
        <Field label="Script">
          {(p) => (
            <select {...p} className="field" value={v.slokaScript} onChange={(e) => set({ slokaScript: e.target.value as typeof v.slokaScript })}>
              <option value="TELUGU">Telugu</option>
              <option value="SANSKRIT">Sanskrit</option>
              <option value="ENGLISH">English</option>
            </select>
          )}
        </Field>
      </div>
      <Toggle label="Keep counting past the target" hint="Off: counting stops when the day is complete." checked={v.allowExtra} onChange={(allowExtra) => set({ allowExtra })} />
      {errors.form && (
        <p role="alert" className="text-danger">
          {errors.form}
        </p>
      )}
      <div className="flex items-center gap-4">
        <button className="btn btn-main" disabled={state === "busy"}>
          {submitLabel}
        </button>
        <span role="status" className="text-soft">
          {state === "done" && "Saved."}
        </span>
      </div>
    </form>
  );
}
