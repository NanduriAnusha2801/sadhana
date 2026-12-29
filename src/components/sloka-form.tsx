"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { usePractice, type SlokaView } from "@/client/practice";
import { formatDate } from "@/lib/dates";
import { REMINDER_DEFAULTS } from "@/lib/defaults";
import { num, plural } from "@/lib/format";
import { SLOKA_ICONS } from "@/lib/icons";
import { detailsInput, reminderInput, type PlanInput } from "@/lib/schemas";
import { Confirm } from "./confirm";
import { Field, Section } from "./form";
import { PlanFields, usePlan } from "./plan-fields";
import { ReminderFields } from "./reminder-fields";
import { SlokaIcon } from "./sloka-icon";

export const SCRIPT_LANG = { TELUGU: "te", SANSKRIT: "sa", ENGLISH: "en" } as const;

/** What an edited plan will do, in the person's terms. */
function planChanges(sloka: SlokaView, plan: PlanInput): string[] {
  const { journey, view } = sloka;
  const out: string[] = [];
  if (plan.dailyTarget !== journey.dailyTarget) {
    const count = view.today?.count ?? 0;
    const effect = !view.today
      ? "It applies to every day still to come."
      : `It applies from today, not tomorrow. ${count >= plan.dailyTarget ? `Your ${num(count)} so far will complete today.` : view.today.status === "completed" ? `Today will reopen, with ${num(plan.dailyTarget - count)} left.` : `Today will need ${num(plan.dailyTarget - count)} more.`}`;
    out.push(`Daily target: ${num(journey.dailyTarget)} becomes ${num(plan.dailyTarget)}. ${effect} Earlier days keep their own counts and targets.`);
  }
  if (plan.totalDays !== journey.totalDays) out.push(`Length: ${plural(journey.totalDays, "day")} becomes ${plural(plan.totalDays, "day")}, immediately. No recorded day is removed.`);
  if (plan.startDate !== journey.startDate) out.push(`Start date: ${formatDate(journey.startDate)} becomes ${formatDate(plan.startDate)}, so day numbers shift. Every count stays on its own date.`);
  return out;
}

/** Adds a sloka, or edits one. */
export function SlokaForm({ sloka, onSaved }: { sloka?: SlokaView; onSaved?: (id: string) => void }) {
  const { today, mutate } = usePractice();
  const router = useRouter();
  const [details, setDetails] = useState(() => ({
    name: sloka?.name ?? "",
    text: sloka?.text ?? "",
    script: sloka?.script ?? ("SANSKRIT" as const),
    description: sloka?.description ?? "",
    icon: sloka?.icon ?? "om",
  }));
  const plan = usePlan(sloka?.journey ?? null, sloka?.journey.startDate ?? today);
  const [reminders, setReminders] = useState(sloka?.reminders ?? REMINDER_DEFAULTS);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [asking, setAsking] = useState<PlanInput | null>(null);
  const [busy, setBusy] = useState(false);
  // Made once, so pressing the button again after a lost reply can't add two.
  const [newId] = useState(() => crypto.randomUUID());
  const set = (patch: Partial<typeof details>) => setDetails({ ...details, ...patch });

  function read() {
    const d = detailsInput.safeParse(details);
    const r = reminderInput.safeParse(reminders);
    const p = plan.read();
    const found: Record<string, string> = {};
    if (!d.success) for (const i of d.error.issues) found[String(i.path[0])] ??= i.message;
    if (!r.success) found.reminders = r.error.issues[0].message;
    if (!d.success || !r.success || !p) found.form = "Check the fields marked above.";
    setErrors(found);
    return d.success && r.success && p ? { details: d.data, reminders: r.data, plan: p } : null;
  }

  async function save() {
    const input = read();
    if (!input) return;
    setBusy(true);
    try {
      if (sloka) await mutate(`/api/slokas/${sloka.id}`, "PATCH", input);
      else await mutate("/api/slokas", "POST", { id: newId, ...input });
      const id = sloka?.id ?? newId;
      if (onSaved) onSaved(id);
      else router.push(sloka ? `/slokas/${id}` : "/");
    } catch (e) {
      setErrors({ form: (e as Error).message });
    } finally {
      setBusy(false);
      setAsking(null);
    }
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const input = read();
    if (!input) return;
    if (sloka && planChanges(sloka, input.plan).length) setAsking(input.plan);
    else void save();
  }

  return (
    <form onSubmit={submit} noValidate>
      <Section title="The sloka">
        <Field label="Name" error={errors.name}>
          {(p) => <input {...p} className="field" value={details.name} maxLength={120} placeholder="Hanuman Chalisa" onChange={(e) => set({ name: e.target.value })} />}
        </Field>
        <fieldset>
          <legend className="mb-2 font-medium">Symbol</legend>
          <div className="flex flex-wrap gap-2">
            {SLOKA_ICONS.map((icon) => (
              <label key={icon} title={icon} className="grid size-12 place-items-center rounded-full border border-line bg-paper text-kumkum has-checked:border-saffron has-checked:bg-gold/20 has-checked:ring-1 has-checked:ring-saffron has-focus-visible:outline-3 has-focus-visible:outline-offset-3 has-focus-visible:outline-saffron">
                <input type="radio" name="icon" className="sr-only" aria-label={icon} checked={details.icon === icon} onChange={() => set({ icon })} />
                <SlokaIcon name={icon} size={22} />
              </label>
            ))}
          </div>
        </fieldset>
        <Field label="Description (optional)" error={errors.description} hint="Why you've taken this up, or how you practise it.">
          {(p) => <input {...p} className="field" value={details.description} maxLength={500} onChange={(e) => set({ description: e.target.value })} />}
        </Field>
        <div className="grid gap-5 sm:grid-cols-[1fr_12rem] sm:items-start">
          <Field label="Sloka text (optional)" error={errors.text} hint="Shown beneath the mala while you chant.">
            {(p) => <textarea {...p} className="field min-h-28 font-display text-lg leading-relaxed" lang={SCRIPT_LANG[details.script]} value={details.text} onChange={(e) => set({ text: e.target.value })} />}
          </Field>
          <Field label="Script">
            {(p) => (
              <select {...p} className="field" value={details.script} onChange={(e) => set({ script: e.target.value as typeof details.script })}>
                <option value="TELUGU">Telugu</option>
                <option value="SANSKRIT">Sanskrit</option>
                <option value="ENGLISH">English</option>
              </select>
            )}
          </Field>
        </div>
      </Section>
      <Section title="Your vow">
        <PlanFields plan={plan} />
        {sloka && <p className="text-soft">A new target or length applies from today. Earlier days keep their counts and the target they had.</p>}
      </Section>
      <Section title="Reminders">
        <ReminderFields value={reminders} error={errors.reminders} onChange={setReminders} />
      </Section>
      <div className="border-t border-line pt-6">
        {errors.form && (
          <p role="alert" className="mb-4 text-danger">
            {errors.form}
          </p>
        )}
        <button className="btn btn-main min-h-14 w-full text-lg sm:w-auto sm:px-10" disabled={busy}>
          {sloka ? "Save changes" : "Begin this sadhana"}
        </button>
      </div>
      <Confirm open={asking !== null} tone="main" title="Change this journey?" action="Save changes" busy={busy} onConfirm={save} onClose={() => setAsking(null)}>
        <ul className="space-y-3">{asking && planChanges(sloka!, asking).map((line) => <li key={line}>{line}</li>)}</ul>
      </Confirm>
    </form>
  );
}
