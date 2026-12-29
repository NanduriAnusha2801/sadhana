"use client";

import { useEffect, useRef, useState } from "react";
import { api } from "@/client/api";
import { forgetCopies, usePractice } from "@/client/practice";
import { Diya } from "./diya";

const LOCK_KEY = "sadhana:locked";
const ACTIVE_KEY = "sadhana:active";

/** Starts the inactivity clock afresh. */
export const markActive = () => localStorage.setItem(ACTIVE_KEY, String(Date.now()));

/** Asks for the passcode, or the recovery key. Used wherever the app is locked. */
export function UnlockForm({ mode, numeric, before, onUnlocked }: { mode: "passcode" | "recovery"; numeric: boolean; before?: Promise<unknown>; onUnlocked: () => void }) {
  const [recovery, setRecovery] = useState(false);
  const [value, setValue] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const first = mode === "recovery";
  const useKey = first || recovery;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      await before;
      await api("/api/unlock", "POST", { passcode: value, recovery: useKey });
      localStorage.removeItem(LOCK_KEY);
      markActive();
      onUnlocked();
    } catch (e) {
      setError((e as Error).message);
      setValue("");
      setBusy(false);
    }
  }

  return (
    <main className="mx-auto grid min-h-dvh max-w-sm content-center gap-6 px-6 py-8">
      <Diya className="mx-auto w-36 short:w-20" />
      <h1 className="text-center text-4xl">Sadhana</h1>
      <form onSubmit={submit} className="space-y-4">
        <label className="block">
          <span className="mb-1.5 block font-medium">{useKey ? "Recovery key" : numeric ? "PIN" : "Passcode"}</span>
          <input
            key={String(useKey)}
            type="password"
            inputMode={!useKey && numeric ? "numeric" : undefined}
            autoComplete={useKey ? "off" : "current-password"}
            autoCapitalize="none"
            autoFocus
            aria-invalid={error ? true : undefined}
            className={`field min-h-14 text-center text-xl ${!useKey && numeric ? "tracking-[0.35em]" : ""}`}
            value={value}
            onChange={(e) => setValue(e.target.value)}
          />
        </label>
        {useKey && <p className="text-sm text-soft">{first ? "The APP_PASSCODE set on your server. You'll choose your own passcode next." : "The APP_PASSCODE set on your server. After it, choose a new passcode."}</p>}
        {error && (
          <p role="alert" className="text-danger">
            {error}
          </p>
        )}
        <button className="btn btn-main w-full" disabled={busy || !value}>
          Unlock
        </button>
        {!first && (
          <button
            type="button"
            className="btn w-full text-soft hover:text-ink"
            onClick={() => {
              setRecovery(!recovery);
              setValue("");
              setError("");
            }}
          >
            {recovery ? "Use my passcode" : "Forgot passcode?"}
          </button>
        )}
      </form>
    </main>
  );
}

/** Covers the app after it locks itself, without needing a connection. */
export function LockScreen() {
  const { security, online } = usePractice();
  // Sign out on the server first, and let that finish before signing in
  // again, or its reply would clear the new cookie.
  const [signedOut] = useState(() => (typeof window === "undefined" ? undefined : api("/api/security/lock", "POST").catch(() => {})));
  return (
    <>
      {!online && (
        <p role="status" className="bg-gold/15 px-5 py-2.5 text-center">
          Locked. Connect to the internet to unlock; saved taps are safe.
        </p>
      )}
      <UnlockForm mode={security.passcodeSet ? "passcode" : "recovery"} numeric={security.numeric} before={signedOut} onUnlocked={() => window.location.reload()} />
    </>
  );
}

/** The /unlock page: the server refused this device before showing anything. */
export function UnlockPage(props: { mode: "passcode" | "recovery"; numeric: boolean }) {
  useEffect(forgetCopies, []);
  return <UnlockForm {...props} onUnlocked={() => window.location.replace(new URL("/", window.location.href))} />;
}

/** Locks after the chosen time without a touch or key press. */
export function AutoLock() {
  const { security, lock } = usePractice();
  const minutes = security.passcodeSet ? security.autoLockMinutes : null;
  const pinged = useRef(0);

  useEffect(() => {
    if (!minutes) return;
    const limit = minutes * 60_000;
    const last = () => Number(localStorage.getItem(ACTIVE_KEY) ?? 0);
    const check = () => {
      if (Date.now() - last() < limit) return true;
      lock();
      return false;
    };
    const active = () => {
      // Waking after the limit must lock, not count as activity.
      if (!check()) return;
      const now = Date.now();
      if (now - last() > 1000) markActive();
      if (now - pinged.current > Math.min(60_000, limit / 6)) {
        pinged.current = now;
        api("/api/security/activity", "POST").catch(() => {});
      }
    };
    if (!last()) markActive();
    check();
    const timer = setInterval(check, 5000);
    const events = ["pointerdown", "keydown", "scroll"] as const;
    events.forEach((e) => window.addEventListener(e, active, { passive: true, capture: true }));
    document.addEventListener("visibilitychange", check);
    return () => {
      clearInterval(timer);
      events.forEach((e) => window.removeEventListener(e, active, { capture: true }));
      document.removeEventListener("visibilitychange", check);
    };
  }, [minutes, lock]);
  return null;
}
