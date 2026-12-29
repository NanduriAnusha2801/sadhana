"use client";

import { Plus, X } from "lucide-react";
import { useState } from "react";
import { formatMinute, inputToMinute, minuteToInput } from "@/lib/dates";
import { REMINDER_MESSAGES, reminderSlots } from "@/lib/reminders";
import type { ReminderPreferences } from "@/lib/types";
import { Field, Toggle } from "./form";

const INTERVALS = Array.from({ length: 24 }, (_, i) => (i + 1) * 30);
const intervalLabel = (m: number) => {
  const h = Math.floor(m / 60);
  const hours = h ? `${h} ${h === 1 ? "hour" : "hours"}` : "";
  return `Every ${[hours, m % 60 ? "30 minutes" : ""].filter(Boolean).join(" ")}`;
};

/** One sloka's reminder schedule. The caller saves it. */
export function ReminderFields({ value, error, onChange }: { value: ReminderPreferences; error?: string | null; onChange: (next: ReminderPreferences) => void }) {
  const [time, setTime] = useState("");
  const set = (patch: Partial<ReminderPreferences>) => onChange({ ...value, ...patch });
  const addTime = () => {
    const minute = inputToMinute(time);
    if (minute === null) return;
    set({ customTimes: [...new Set([...value.customTimes, minute])].sort((a, b) => a - b) });
    setTime("");
  };
  const slots = reminderSlots(value);

  return (
    <div className="space-y-5">
      <Toggle label="Remind me" hint="Until the day's target is reached." checked={value.enabled} onChange={(enabled) => set({ enabled })} />
      {value.enabled && (
        <>
          <Field label="Timing">
            {(p) => (
              <select {...p} className="field max-w-md" value={value.mode} onChange={(e) => set({ mode: e.target.value as ReminderPreferences["mode"] })}>
                <option value="INTERVAL">At a regular interval</option>
                <option value="CUSTOM">At times I choose</option>
              </select>
            )}
          </Field>
          {value.mode === "INTERVAL" ? (
            <div className="grid max-w-xl gap-5 sm:grid-cols-3">
              <Field label="Interval">
                {(p) => (
                  <select {...p} className="field" value={value.intervalMinutes} onChange={(e) => set({ intervalMinutes: Number(e.target.value) })}>
                    {INTERVALS.map((m) => (
                      <option key={m} value={m}>
                        {intervalLabel(m)}
                      </option>
                    ))}
                  </select>
                )}
              </Field>
              {(["startMinute", "endMinute"] as const).map((key) => (
                <Field key={key} label={key === "startMinute" ? "From" : "Until"}>
                  {(p) => (
                    <input
                      {...p}
                      type="time"
                      className="field"
                      value={minuteToInput(value[key])}
                      onChange={(e) => {
                        const minute = inputToMinute(e.target.value);
                        if (minute !== null) set({ [key]: minute });
                      }}
                    />
                  )}
                </Field>
              ))}
            </div>
          ) : (
            <div className="flex items-end gap-2.5">
              <Field label="Add a time">{(p) => <input {...p} type="time" className="field w-40" value={time} onChange={(e) => setTime(e.target.value)} />}</Field>
              <button type="button" className="btn btn-quiet" disabled={!time} onClick={addTime}>
                <Plus size={18} aria-hidden /> Add
              </button>
            </div>
          )}
          <ul aria-label="Reminders each day" className="flex flex-wrap gap-2.5">
            {slots.map((slot) => (
              <li key={slot} className={`flex min-h-11 items-center rounded-full border border-line bg-paper pl-4 ${value.mode === "CUSTOM" ? "" : "pr-4"}`}>
                {formatMinute(slot)}
                {value.mode === "CUSTOM" && (
                  <button type="button" aria-label={`Remove ${formatMinute(slot)}`} className="grid size-11 place-items-center text-soft hover:text-danger" onClick={() => set({ customTimes: value.customTimes.filter((t) => t !== slot) })}>
                    <X size={17} aria-hidden />
                  </button>
                )}
              </li>
            ))}
          </ul>
          <Field label="Message (optional)" hint="The sloka's name is always the notification's title.">
            {(p) => <input {...p} className="field" maxLength={160} placeholder={REMINDER_MESSAGES[0]} value={value.message} onChange={(e) => set({ message: e.target.value })} />}
          </Field>
          <div>
            <Toggle label="Sound" hint="With sound off, browsers also silence the vibration." checked={value.soundEnabled} onChange={(soundEnabled) => set({ soundEnabled })} />
            <Toggle label="Vibration" hint="On Android. Your phone's own notification settings have the last word." checked={value.vibrationEnabled} disabled={!value.soundEnabled} onChange={(vibrationEnabled) => set({ vibrationEnabled })} />
          </div>
        </>
      )}
      {error && (
        <p role="alert" className="text-danger">
          {error}
        </p>
      )}
    </div>
  );
}
