"use client";

import { Download, Plus, X } from "lucide-react";
import { useMemo, useState, useSyncExternalStore } from "react";
import { usePractice } from "@/client/practice";
import { isIos, isStandalone } from "@/client/push";
import { num } from "@/lib/format";
import type { JourneyInput } from "@/lib/schemas";
import type { Preferences } from "@/lib/types";
import { Begin } from "./begin";
import { Confirm } from "./confirm";
import { Field, Section, Toggle } from "./form";
import { JourneyForm } from "./journey-form";
import { installStore } from "./pwa";

const never = () => () => {};

export function SettingsView() {
  const { journey, view, today, preferences: saved, mutate, online } = usePractice();
  // Controls move at once; if saving fails they return to the saved value.
  const [draft, setDraft] = useState<Partial<Preferences>>({});
  const preferences = { ...saved, ...draft };
  const [error, setError] = useState<string | null>(null);
  const [dialog, setDialog] = useState<"day" | "journey" | null>(null);
  const [next, setNext] = useState<JourneyInput | null>(null);
  const [erase, setErase] = useState(false);
  const [busy, setBusy] = useState(false);
  const [amount, setAmount] = useState("");
  const install = useSyncExternalStore(installStore.subscribe, installStore.get, () => null);
  const device = useSyncExternalStore(never, () => (isStandalone() ? "installed" : isIos() ? "ios" : "other"), () => "other");
  const zones = useMemo(() => [...new Set([saved.timezone, "Asia/Kolkata", ...Intl.supportedValuesOf("timeZone")])], [saved.timezone]);

  if (!journey || !view) return <Begin />;

  const save = async (patch: Partial<Preferences>) => {
    setError(null);
    setDraft((d) => ({ ...d, ...patch }));
    try {
      await mutate("/api/preferences", "PATCH", patch);
    } catch (e) {
      setError((e as Error).message);
    }
    setDraft((d) => Object.fromEntries(Object.entries(d).filter(([k, v]) => patch[k as keyof Preferences] !== v)));
  };

  async function confirm() {
    setBusy(true);
    setError(null);
    try {
      if (dialog === "day") await mutate("/api/practice/reset", "POST", { confirm: true });
      else await mutate("/api/journey", "POST", { ...next, previous: erase ? "delete" : "archive" });
      setDialog(null);
      setErase(false);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const extra = Number(amount);
  const canAdd = Number.isInteger(extra) && extra >= 2 && extra <= 1080 && preferences.quickAddAmounts.length < 6;

  return (
    <div>
      <h1 className="mb-8 text-4xl sm:text-5xl">Settings</h1>
      {!online && <p className="mb-6 text-soft">You&apos;re offline. Settings can be changed once you reconnect.</p>}
      {error && !dialog && (
        <p role="alert" className="mb-6 text-danger">
          {error}
        </p>
      )}

      <Section title="This journey">
        <JourneyForm key={journey.id} from={journey} startDate={journey.startDate} submitLabel="Save journey" onSubmit={(input) => mutate("/api/journey", "PATCH", input)} />
        <p className="text-soft">A new target applies from today. Earlier days keep their counts and the target they had.</p>
      </Section>

      <Section title="While chanting">
        <Toggle label="Bead sound" hint="A soft click as each bead passes." checked={preferences.soundEnabled} onChange={(soundEnabled) => save({ soundEnabled })} />
        <Toggle label="Vibration" hint="On Android. iPhones don't let web apps vibrate." checked={preferences.vibrationEnabled} onChange={(vibrationEnabled) => save({ vibrationEnabled })} />
        <Toggle label="Quick-add buttons" hint="For repetitions you chanted away from the app." checked={preferences.quickAddEnabled} onChange={(quickAddEnabled) => save({ quickAddEnabled })} />
        {preferences.quickAddEnabled && (
          <div>
            <ul className="flex flex-wrap gap-2.5">
              {preferences.quickAddAmounts.map((n) => (
                <li key={n} className="flex items-center rounded-full border border-line bg-paper pl-4">
                  +{n}
                  <button aria-label={`Remove +${n}`} disabled={preferences.quickAddAmounts.length === 1} className="grid size-11 place-items-center text-soft hover:text-danger disabled:opacity-40" onClick={() => save({ quickAddAmounts: preferences.quickAddAmounts.filter((x) => x !== n) })}>
                    <X size={17} aria-hidden />
                  </button>
                </li>
              ))}
            </ul>
            <form
              className="mt-3 flex gap-2.5"
              onSubmit={(e) => {
                e.preventDefault();
                if (!canAdd) return;
                void save({ quickAddAmounts: [...preferences.quickAddAmounts, extra] });
                setAmount("");
              }}
            >
              <input aria-label="New quick-add amount, 2 to 1080" placeholder="Amount" type="number" inputMode="numeric" min={2} max={1080} className="field w-32" value={amount} onChange={(e) => setAmount(e.target.value)} />
              <button className="btn btn-quiet" disabled={!canAdd}>
                <Plus size={18} aria-hidden /> Add
              </button>
            </form>
          </div>
        )}
      </Section>

      <Section title="App">
        <fieldset>
          <legend className="mb-2 font-medium">Theme</legend>
          <div className="grid max-w-md grid-cols-3 gap-2.5">
            {(["LIGHT", "DARK", "SYSTEM"] as const).map((theme) => (
              <label key={theme} className="grid min-h-12 place-items-center rounded-lg border border-line bg-paper has-checked:border-saffron has-checked:ring-1 has-checked:ring-saffron has-focus-visible:outline-3 has-focus-visible:outline-offset-3 has-focus-visible:outline-saffron">
                <input type="radio" name="theme" className="sr-only" checked={preferences.theme === theme} onChange={() => save({ theme })} />
                {{ LIGHT: "Light", DARK: "Dark", SYSTEM: "Same as device" }[theme]}
              </label>
            ))}
          </div>
        </fieldset>
        <Field label="Timezone" hint="Decides when your day turns over at midnight, and when reminders arrive.">
          {(p) => (
            <select {...p} className="field max-w-md" value={preferences.timezone} onChange={(e) => save({ timezone: e.target.value })}>
              {zones.map((z) => (
                <option key={z} value={z}>
                  {z.replaceAll("_", " ")}
                </option>
              ))}
            </select>
          )}
        </Field>
        <div>
          <p className="font-medium">Install on this device</p>
          {device === "installed" ? (
            <p className="text-soft">Installed.</p>
          ) : install ? (
            <button className="btn btn-quiet mt-2" onClick={() => install.prompt().then(installStore.clear)}>
              <Download size={18} aria-hidden /> Install Sadhana
            </button>
          ) : (
            <p className="text-soft">{device === "ios" ? "In Safari, tap Share, then Add to Home Screen." : "Open your browser's menu and choose Install app or Add to Home screen."}</p>
          )}
        </div>
      </Section>

      <Section title="New journey" id="new-journey">
        <p className="text-soft">Starts again from day 1 with the vow you set here. Your current journey moves to Earlier journeys with all its counts.</p>
        <details open={view.phase === "finished" || undefined} className="rounded-2xl border border-danger/40 p-5">
          <summary className="font-medium text-danger">Reset the entire journey</summary>
          <div className="pt-5">
            <JourneyForm
              key={`new-${journey.id}`}
              from={journey}
              startDate={today}
              submitLabel="Reset and start new"
              onSubmit={async (input) => {
                setNext(input);
                setError(null);
                setDialog("journey");
              }}
            />
          </div>
        </details>
      </Section>

      <Section title="Today's count">
        <p className="text-soft">Sets today back to zero. Every other day stays as it is.</p>
        <button
          className="btn btn-danger"
          disabled={!view.today?.count}
          onClick={() => {
            setError(null);
            setDialog("day");
          }}
        >
          Reset today&apos;s count
        </button>
      </Section>

      <Confirm open={dialog === "day"} title="Reset today's count?" action="Reset today" busy={busy} error={error} onConfirm={confirm} onClose={() => setDialog(null)}>
        <p>Today&apos;s {num(view.today?.count ?? 0)} repetitions will go back to zero. This can&apos;t be undone. Your other days aren&apos;t affected.</p>
      </Confirm>
      <Confirm open={dialog === "journey"} title="Reset the entire journey?" action={erase ? "Delete and start new" : "Archive and start new"} busy={busy} error={error} onConfirm={confirm} onClose={() => setDialog(null)}>
        <p>
          You&apos;ll start from day 1 of {next?.totalDays}, with {num(next?.dailyTarget ?? 0)} repetitions a day. The current journey ({num(view.totalRepetitions)} repetitions, {view.completedDays} days completed) {erase ? "will be erased for good." : "will be kept under Earlier journeys."}
        </p>
        <label className="flex min-h-11 items-center gap-3 text-ink">
          <input type="checkbox" className="size-5 accent-[var(--danger)]" checked={erase} onChange={(e) => setErase(e.target.checked)} />
          Delete the current journey instead of keeping it
        </label>
      </Confirm>
    </div>
  );
}
