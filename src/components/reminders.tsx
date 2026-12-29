"use client";

import { Bell, Plus, X } from "lucide-react";
import { useEffect, useState } from "react";
import { api } from "@/client/api";
import { usePractice } from "@/client/practice";
import { currentSubscription, disablePush, enablePush, pushSupport, type PushSupport } from "@/client/push";
import { formatMinute, inputToMinute, minuteToInput } from "@/lib/dates";
import { reminderSlots } from "@/lib/reminders";
import { reminderInput } from "@/lib/schemas";
import type { ReminderPreferences } from "@/lib/types";
import { Field, Section, Toggle } from "./form";

const INTERVALS = Array.from({ length: 24 }, (_, i) => (i + 1) * 30);
const intervalLabel = (m: number) => {
  const h = Math.floor(m / 60);
  const hours = h ? `${h} ${h === 1 ? "hour" : "hours"}` : "";
  return `Every ${[hours, m % 60 ? "30 minutes" : ""].filter(Boolean).join(" ")}`;
};

export function RemindersView() {
  const { reminders, vapidPublicKey, mutate, upNext, view } = usePractice();
  const [form, setForm] = useState<ReminderPreferences>(reminders);
  const [support, setSupport] = useState<PushSupport | null>(null);
  const [subscribed, setSubscribed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ text: string; bad?: boolean } | null>(null);
  const [time, setTime] = useState("");

  useEffect(() => {
    let live = true;
    void (async () => {
      const found = pushSupport();
      const active = found === "ready" && Notification.permission === "granted" && (await currentSubscription()) !== null;
      if (!live) return;
      setSupport(found);
      setSubscribed(active);
    })();
    return () => void (live = false);
  }, []);

  async function run(work: () => Promise<string>) {
    setBusy(true);
    setMessage(null);
    const slow = setTimeout(() => setMessage({ text: "Still working. The first time on a new browser can take up to a minute." }), 4000);
    try {
      const text = await work();
      clearTimeout(slow);
      setMessage({ text });
    } catch (e) {
      setMessage({ text: (e as Error).message, bad: true });
    } finally {
      clearTimeout(slow);
      setSupport(pushSupport());
      setBusy(false);
    }
  }

  const save = (next: ReminderPreferences) => {
    setForm(next);
    const parsed = reminderInput.safeParse(next);
    if (!parsed.success) return setMessage({ text: parsed.error.issues[0].message, bad: true });
    void run(async () => {
      await mutate("/api/reminders", "PUT", parsed.data);
      return "Saved.";
    });
  };

  const turnOn = () =>
    run(async () => {
      await enablePush(vapidPublicKey!);
      localStorage.removeItem("sadhana:push-off");
      setSubscribed(true);
      const next = { ...form, enabled: true };
      setForm(next);
      await mutate("/api/reminders", "PUT", next);
      return "Reminders are on for this device.";
    });
  const turnOff = () =>
    run(async () => {
      await disablePush();
      localStorage.setItem("sadhana:push-off", "1");
      setSubscribed(false);
      return "This device won't receive reminders.";
    });

  const slots = reminderSlots(form);
  const done = view?.today?.status === "completed";

  return (
    <div>
      <h1 className="text-4xl sm:text-5xl">Reminders</h1>
      <p className="mt-2 mb-10 max-w-prose text-lg text-soft">
        {!reminders.enabled || !subscribed
          ? "Gentle nudges through the day, until the day's target is reached."
          : done
            ? "Today is complete, so reminders rest until tomorrow."
            : upNext
              ? `Next one ${upNext.tomorrow ? "tomorrow " : ""}at ${formatMinute(upNext.slot)}.`
              : "No more reminders in this journey."}
      </p>

      <Section title="This device">
        {!vapidPublicKey ? (
          <p>The server isn&apos;t set up to send notifications yet. Add the VAPID keys described in the README, then return here.</p>
        ) : support === "needs-install" ? (
          <p>On iPhone and iPad, notifications work only from the installed app. In Safari, tap Share, choose Add to Home Screen, then open Sadhana from its icon and return to this page.</p>
        ) : support === "unsupported" ? (
          <p>This browser can&apos;t receive push notifications. Try a current version of Chrome, Edge, Firefox or Safari, outside private browsing.</p>
        ) : support === "denied" ? (
          <div className="space-y-2">
            <p className="font-medium">Notifications are blocked for this site.</p>
            <p className="text-soft">To allow them, open the site settings from the icon beside the address bar (or your phone&apos;s app settings if installed), set Notifications to Allow, and reload. Counting works fine without them.</p>
          </div>
        ) : subscribed ? (
          <div className="flex flex-wrap gap-3">
            <button className="btn btn-quiet" disabled={busy} onClick={() => run(async () => (await api("/api/push/test", "POST"), "Test sent. It should appear in a few seconds."))}>
              Send a test notification
            </button>
            <button className="btn text-soft hover:text-ink" disabled={busy} onClick={turnOff}>
              Turn off on this device
            </button>
          </div>
        ) : (
          <div className="space-y-4">
            <p className="text-soft">Your browser will ask for permission. It&apos;s used only for these reminders, which arrive even when Sadhana is closed. Tapping one opens your mala.</p>
            <button className="btn btn-main" disabled={busy || support === null} onClick={turnOn}>
              <Bell size={19} aria-hidden /> Turn on reminders
            </button>
          </div>
        )}
        <p role={message?.bad ? "alert" : "status"} className={`min-h-6 ${message?.bad ? "text-danger" : "text-soft"}`}>
          {message?.text}
        </p>
      </Section>

      <Section title="Schedule">
        <Toggle label="Send reminders" hint="Applies to all your devices." checked={form.enabled} onChange={(enabled) => save({ ...form, enabled })} />
        <Field label="Timing">
          {(p) => (
            <select {...p} className="field max-w-md" value={form.mode} onChange={(e) => save({ ...form, mode: e.target.value as ReminderPreferences["mode"] })}>
              <option value="INTERVAL">At a regular interval</option>
              <option value="CUSTOM">At times I choose</option>
            </select>
          )}
        </Field>
        {form.mode === "INTERVAL" ? (
          <div className="grid max-w-xl gap-5 sm:grid-cols-3">
            <Field label="Interval">
              {(p) => (
                <select {...p} className="field" value={form.intervalMinutes} onChange={(e) => save({ ...form, intervalMinutes: Number(e.target.value) })}>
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
                    value={minuteToInput(form[key])}
                    onChange={(e) => {
                      const minute = inputToMinute(e.target.value);
                      if (minute !== null) setForm({ ...form, [key]: minute });
                    }}
                    onBlur={() => form[key] !== reminders[key] && save(form)}
                  />
                )}
              </Field>
            ))}
          </div>
        ) : (
          <form
            className="flex items-end gap-2.5"
            onSubmit={(e) => {
              e.preventDefault();
              const minute = inputToMinute(time);
              if (minute === null) return;
              save({ ...form, customTimes: [...new Set([...form.customTimes, minute])].sort((a, b) => a - b) });
              setTime("");
            }}
          >
            <Field label="Add a time">{(p) => <input {...p} type="time" className="field w-40" value={time} onChange={(e) => setTime(e.target.value)} />}</Field>
            <button className="btn btn-quiet" disabled={!time}>
              <Plus size={18} aria-hidden /> Add
            </button>
          </form>
        )}
        <div>
          <p className="mb-2 text-soft">Reminders each day</p>
          <ul className="flex flex-wrap gap-2.5">
            {slots.map((slot) => (
              <li key={slot} className={`flex min-h-11 items-center rounded-full border border-line bg-paper pl-4 ${form.mode === "CUSTOM" ? "" : "pr-4"}`}>
                {formatMinute(slot)}
                {form.mode === "CUSTOM" && (
                  <button aria-label={`Remove ${formatMinute(slot)}`} className="grid size-11 place-items-center text-soft hover:text-danger" onClick={() => save({ ...form, customTimes: form.customTimes.filter((t) => t !== slot) })}>
                    <X size={17} aria-hidden />
                  </button>
                )}
              </li>
            ))}
          </ul>
        </div>
      </Section>

      <Section title="Alert style">
        <Toggle label="Sound" hint="With sound off, browsers also silence the vibration." checked={form.soundEnabled} onChange={(soundEnabled) => save({ ...form, soundEnabled })} />
        <Toggle label="Vibration" hint="On Android. Your phone's own notification settings have the last word." checked={form.vibrationEnabled} disabled={!form.soundEnabled} onChange={(vibrationEnabled) => save({ ...form, vibrationEnabled })} />
      </Section>
    </div>
  );
}
