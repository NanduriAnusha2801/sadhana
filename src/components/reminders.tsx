"use client";

import { Bell } from "lucide-react";
import { useEffect, useState } from "react";
import { api } from "@/client/api";
import { usePractice, type SlokaView } from "@/client/practice";
import { currentSubscription, disablePush, enablePush, pushSupport, type PushSupport } from "@/client/push";
import { reminderInput } from "@/lib/schemas";
import { reminderText } from "./dashboard";
import { Section } from "./form";
import { ReminderFields } from "./reminder-fields";
import { SlokaIcon } from "./sloka-icon";

function SlokaReminders({ sloka }: { sloka: SlokaView }) {
  const { mutate } = usePractice();
  const [draft, setDraft] = useState(sloka.reminders);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  async function save() {
    const parsed = reminderInput.safeParse(draft);
    if (!parsed.success) return setError(parsed.error.issues[0].message);
    setBusy(true);
    setError(null);
    try {
      await mutate(`/api/slokas/${sloka.id}`, "PATCH", { reminders: parsed.data });
      setSaved(true);
    } catch (e) {
      setError((e as Error).message);
    }
    setBusy(false);
  }

  return (
    <details data-testid="sloka-reminders">
      <summary className="flex min-h-18 items-center gap-4 py-3">
        <span className="grid w-9 shrink-0 place-items-center text-kumkum">
          <SlokaIcon name={sloka.icon} />
        </span>
        <span className="min-w-0 flex-1 font-display text-xl break-words">{sloka.name}</span>
        <span className="shrink-0 text-soft">{reminderText(sloka)}</span>
      </summary>
      <div className="pt-2 pb-7 sm:pl-13">
        <ReminderFields
          value={draft}
          error={error}
          onChange={(next) => {
            setSaved(false);
            setDraft(next);
          }}
        />
        <div className="mt-5 flex items-center gap-4">
          <button className="btn btn-main" disabled={busy} aria-label={`Save reminders for ${sloka.name}`} onClick={save}>
            Save
          </button>
          <p role="status" className="text-soft">
            {saved && "Saved."}
          </p>
        </div>
      </div>
    </details>
  );
}

export function RemindersView() {
  const { slokas, vapidPublicKey, mutate } = usePractice();
  const [support, setSupport] = useState<PushSupport | null>(null);
  const [subscribed, setSubscribed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ text: string; bad?: boolean } | null>(null);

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

  const turnOn = () =>
    run(async () => {
      await enablePush(vapidPublicKey!);
      localStorage.removeItem("sadhana:push-off");
      setSubscribed(true);
      // Turning on with every schedule off would do nothing, so switch them on.
      if (!slokas.some((s) => s.reminders.enabled)) for (const s of slokas) await mutate(`/api/slokas/${s.id}`, "PATCH", { reminders: { ...s.reminders, enabled: true } });
      return "Reminders are on for this device.";
    });
  const turnOff = () =>
    run(async () => {
      await disablePush();
      localStorage.setItem("sadhana:push-off", "1");
      setSubscribed(false);
      return "This device won't receive reminders.";
    });

  return (
    <div>
      <h1 className="text-4xl sm:text-5xl">Reminders</h1>
      <p className="mt-2 mb-10 max-w-prose text-lg text-soft">
        Each sloka reminds you on its own schedule, until that day&apos;s target is reached. A completed one never quiets the others.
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
            <p className="text-soft">Your browser will ask for permission. It&apos;s used only for these reminders, which arrive even when Sadhana is closed. Tapping one opens that sloka&apos;s mala.</p>
            <button className="btn btn-main" disabled={busy || support === null} onClick={turnOn}>
              <Bell size={19} aria-hidden /> Turn on reminders
            </button>
          </div>
        )}
        <p role={message?.bad ? "alert" : "status"} className={`min-h-6 ${message?.bad ? "text-danger" : "text-soft"}`}>
          {message?.text}
        </p>
      </Section>

      <Section title="Schedules">
        {slokas.length ? (
          <div className="divide-y divide-line border-y border-line">
            {slokas.map((s) => (
              // A new key when the saved schedule changes elsewhere on the page.
              <SlokaReminders key={`${s.id}-${s.reminders.enabled}`} sloka={s} />
            ))}
          </div>
        ) : (
          <p className="text-soft">Add a sloka to set its reminders.</p>
        )}
        <p className="text-soft">Schedules apply on all your devices.</p>
      </Section>
    </div>
  );
}
