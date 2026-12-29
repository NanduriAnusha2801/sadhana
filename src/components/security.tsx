"use client";

import { useState } from "react";
import { usePractice } from "@/client/practice";
import { AUTO_LOCK_CHOICES } from "@/lib/defaults";
import { newPasscode } from "@/lib/schemas";
import { Confirm } from "./confirm";
import { Field } from "./form";
import { markActive } from "./lock";

/** Creates a passcode, or changes it given the current one. */
export function PasscodeForm({ onDone, submitLabel }: { onDone?: () => void; submitLabel: string }) {
  const { security, mutate } = usePractice();
  const askCurrent = security.passcodeSet && !security.viaRecovery;
  const [v, setV] = useState({ current: "", next: "", again: "" });
  const [errors, setErrors] = useState<Partial<Record<"current" | "next" | "again" | "form", string>>>({});
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (askCurrent && !v.current) return setErrors({ current: "Enter your current passcode" });
    const parsed = newPasscode.safeParse(v.next);
    if (!parsed.success) return setErrors({ next: parsed.error.issues[0].message });
    if (v.next !== v.again) return setErrors({ again: "The two entries don't match" });
    setErrors({});
    setBusy(true);
    try {
      await mutate("/api/security/passcode", "PUT", { current: askCurrent ? v.current : undefined, next: v.next });
      setV({ current: "", next: "", again: "" });
      onDone?.();
    } catch (e) {
      setErrors({ form: (e as Error).message });
    } finally {
      setBusy(false);
    }
  }

  const input = (key: keyof typeof v, auto: string) =>
    function PasscodeInput(p: object) {
      return <input {...p} type="password" autoComplete={auto} autoCapitalize="none" maxLength={128} className="field" value={v[key]} onChange={(e) => setV({ ...v, [key]: e.target.value })} />;
    };
  return (
    <form onSubmit={submit} className="max-w-md space-y-5" noValidate>
      {askCurrent && (
        <Field label="Current passcode" error={errors.current}>
          {input("current", "current-password")}
        </Field>
      )}
      <Field label="New passcode" error={errors.next} hint="A PIN of 6 or more digits, or a phrase of 8 or more characters. A phrase is safer.">
        {input("next", "new-password")}
      </Field>
      <Field label="Confirm new passcode" error={errors.again}>
        {input("again", "new-password")}
      </Field>
      {errors.form && (
        <p role="alert" className="text-danger">
          {errors.form}
        </p>
      )}
      <button className="btn btn-main" disabled={busy}>
        {submitLabel}
      </button>
    </form>
  );
}

const lockLabel = (m: number) => (m < 60 ? `After ${m} ${m === 1 ? "minute" : "minutes"}` : `After ${m / 60} ${m === 60 ? "hour" : "hours"}`);

export function SecuritySettings() {
  const { security, mutate, lock } = usePractice();
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [current, setCurrent] = useState("");
  const [busy, setBusy] = useState(false);
  const { passcodeSet } = security;
  const editing = !passcodeSet || open || security.viaRecovery;

  async function run(work: () => Promise<unknown>, done: string) {
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      await work();
      setMessage(done);
      return true;
    } catch (e) {
      setError((e as Error).message);
      return false;
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <p className="text-soft">
        {security.viaRecovery
          ? "You signed in with the recovery key. Choose a new passcode now."
          : passcodeSet
            ? "Sadhana asks for your passcode on every new device, and here after it locks."
            : "No passcode is set. Create one to keep your practice private."}
      </p>
      {editing ? (
        <PasscodeForm
          submitLabel={passcodeSet ? "Change passcode" : "Create passcode"}
          onDone={() => {
            setOpen(false);
            setError(null);
            setMessage(passcodeSet ? "Passcode changed. Other devices have been signed out." : "Passcode created.");
          }}
        />
      ) : (
        <div className="flex flex-wrap gap-3">
          <button
            className="btn btn-quiet"
            onClick={() => {
              setMessage(null);
              setOpen(true);
            }}
          >
            Change passcode
          </button>
          <button className="btn btn-quiet" onClick={lock}>
            Lock now
          </button>
        </div>
      )}
      <p role="status" className="font-medium text-kumkum empty:hidden">
        {message}
      </p>
      {error && !removing && (
        <p role="alert" className="text-danger">
          {error}
        </p>
      )}
      {passcodeSet && !security.viaRecovery && (
        <>
          <Field label="Lock when not in use" hint="Counting keeps the app awake. Taps saved offline survive a lock.">
            {(p) => (
              <select
                {...p}
                className="field max-w-md"
                disabled={busy}
                value={security.autoLockMinutes ?? ""}
                onChange={(e) => {
                  markActive();
                  void run(() => mutate("/api/security", "PATCH", { autoLockMinutes: e.target.value ? Number(e.target.value) : null }), "Saved.");
                }}
              >
                <option value="">Never</option>
                {AUTO_LOCK_CHOICES.map((m) => (
                  <option key={m} value={m}>
                    {lockLabel(m)}
                  </option>
                ))}
              </select>
            )}
          </Field>
          <button
            className="btn btn-danger"
            onClick={() => {
              setCurrent("");
              setError(null);
              setMessage(null);
              setRemoving(true);
            }}
          >
            Turn off passcode
          </button>
        </>
      )}
      <Confirm
        open={removing}
        title="Turn off the passcode?"
        action="Turn off passcode"
        busy={busy || !current}
        error={error}
        onClose={() => setRemoving(false)}
        onConfirm={async () => {
          if (await run(() => mutate("/api/security/passcode", "DELETE", { current }), "Passcode turned off.")) setRemoving(false);
        }}
      >
        <p>
          {security.recoveryAvailable
            ? "This device will open without asking, and won't lock itself. New devices will need the recovery key."
            : "Anyone who can open this address will be able to see and change your practice."}
        </p>
        <Field label="Current passcode">
          {(p) => <input {...p} type="password" autoComplete="current-password" inputMode={security.numeric ? "numeric" : undefined} className="field" value={current} onChange={(e) => setCurrent(e.target.value)} />}
        </Field>
      </Confirm>
    </div>
  );
}
