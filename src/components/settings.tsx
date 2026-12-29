"use client";

import { Download, Plus, X } from "lucide-react";
import Link from "next/link";
import { useMemo, useState, useSyncExternalStore } from "react";
import { usePractice } from "@/client/practice";
import { isIos, isStandalone } from "@/client/push";
import type { Preferences } from "@/lib/types";
import { Field, Section, Toggle } from "./form";
import { installStore } from "./pwa";
import { SecuritySettings } from "./security";

const never = () => () => {};

export function SettingsView() {
  const { slokas, preferences: saved, mutate, online } = usePractice();
  // Controls move at once; if saving fails they return to the saved value.
  const [draft, setDraft] = useState<Partial<Preferences>>({});
  const preferences = { ...saved, ...draft };
  const [error, setError] = useState<string | null>(null);
  const [amount, setAmount] = useState("");
  const install = useSyncExternalStore(installStore.subscribe, installStore.get, () => null);
  const device = useSyncExternalStore(never, () => (isStandalone() ? "installed" : isIos() ? "ios" : "other"), () => "other");
  const zones = useMemo(() => [...new Set([saved.timezone, "Asia/Kolkata", ...Intl.supportedValuesOf("timeZone")])], [saved.timezone]);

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

  const extra = Number(amount);
  const canAdd = Number.isInteger(extra) && extra >= 2 && extra <= 1080 && preferences.quickAddAmounts.length < 6;

  return (
    <div>
      <h1 className="mb-8 text-4xl sm:text-5xl">Settings</h1>
      {!online && <p className="mb-6 text-soft">You&apos;re offline. Settings can be changed once you reconnect.</p>}
      {error && (
        <p role="alert" className="mb-6 text-danger">
          {error}
        </p>
      )}

      <Section title="Your slokas">
        <ul className="divide-y divide-line border-y border-line">
          {slokas.map((s) => (
            <li key={s.id} className="flex items-center justify-between gap-4 py-1">
              <Link href={`/slokas/${s.id}`} className="flex min-h-12 min-w-0 flex-1 items-center font-medium break-words">
                {s.name}
              </Link>
              <Link href={`/slokas/${s.id}/edit`} aria-label={`Edit ${s.name}`} className="flex min-h-12 items-center px-3 text-ember">
                Edit
              </Link>
            </li>
          ))}
        </ul>
        <p className="text-soft">Open a sloka to pause, extend, restart, reset or archive it.</p>
        <Link href="/slokas/new" className="btn btn-quiet">
          <Plus size={18} aria-hidden /> Add new sloka
        </Link>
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

      <Section title="Security" id="security">
        <SecuritySettings />
      </Section>
    </div>
  );
}
