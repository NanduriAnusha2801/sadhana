"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { localTime } from "@/lib/dates";
import { buildJourneyView, type JourneyView } from "@/lib/journey";
import { nextReminder } from "@/lib/reminders";
import type { CountOp, JourneyData, Preferences, ReminderPreferences, Snapshot, SyncResult } from "@/lib/types";
import { ApiError, api } from "./api";
import { Outbox, withPending } from "./outbox";

const CACHE_KEY = "sadhana:snapshot";
const PAUSE_KEY = "sadhana:paused";
const FLUSH_DELAY_MS = 400;
const BATCH = 200;

interface Practice {
  preferences: Preferences;
  reminders: ReminderPreferences;
  vapidPublicKey: string | null;
  today: string;
  /** Minutes after local midnight, refreshed as time passes. */
  minute: number;
  journey: JourneyData | null;
  view: JourneyView | null;
  canUndo: boolean;
  upNext: { slot: number; tomorrow: boolean } | null;
  /** Taps the server hasn't confirmed yet. */
  waiting: number;
  online: boolean;
  paused: boolean;
  setPaused: (paused: boolean) => void;
  /** Returns false when nothing was counted. */
  count: (amount?: number) => boolean;
  undo: () => boolean;
  /** Runs a server change after all waiting taps are saved. */
  mutate: (path: string, method: string, data?: unknown) => Promise<Snapshot>;
  notice: string | null;
  notify: (message: string | null) => void;
}

const Context = createContext<Practice | null>(null);

export function usePractice() {
  const value = useContext(Context);
  if (!value) throw new Error("usePractice needs PracticeProvider");
  return value;
}

export function PracticeProvider({ initial, children }: { initial: Snapshot; children: ReactNode }) {
  const [snapshot, setSnapshot] = useState(initial);
  const [pending, setPending] = useState<CountOp[]>([]);
  const [now, setNow] = useState(() => new Date(initial.serverNow));
  const [online, setOnline] = useState(true);
  const [paused, setPausedState] = useState(false);
  const [notice, notify] = useState<string | null>(null);

  const outbox = useRef<Outbox | null>(null);
  const latest = useRef(snapshot);
  const skew = useRef(0);
  const chain = useRef<Promise<unknown>>(Promise.resolve());
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  const correctedNow = () => new Date(Date.now() + skew.current);

  const adopt = useCallback((next: Snapshot, measuredNow: boolean) => {
    if (measuredNow) skew.current = Date.parse(next.serverNow) - Date.now();
    latest.current = next;
    setSnapshot(next);
    setPending(outbox.current?.list() ?? []);
    setNow(new Date(Date.now() + skew.current));
    try {
      localStorage.setItem(CACHE_KEY, JSON.stringify(next));
    } catch {
      // Storage full: only the offline copy is lost, never a tap.
    }
  }, []);

  /** One network exchange at a time, so replies can't land out of order. */
  const enqueue = useCallback(<T,>(work: () => Promise<T>): Promise<T> => {
    const next = chain.current.then(work, work);
    chain.current = next.catch(() => {});
    return next;
  }, []);

  /** Sends waiting taps and refreshes. Resolves once none are left. */
  const push = useCallback(async () => {
    const box = outbox.current;
    if (!box) return;
    do {
      const ops = box.list().slice(0, BATCH);
      try {
        if (!ops.length) {
          adopt(await api<Snapshot>("/api/today"), true);
        } else {
          const { snapshot: next, results } = await api<SyncResult>("/api/practice/sync", "POST", { ops });
          box.remove(results.map((r) => r.id));
          const lost = results.filter((r) => r.outcome === "rejected").length;
          if (lost) notify(`${lost} saved ${lost === 1 ? "repetition belongs" : "repetitions belong"} to a journey that has since been reset, so ${lost === 1 ? "it wasn't" : "they weren't"} added.`);
          adopt(next, true);
        }
        setOnline(true);
      } catch (error) {
        if (error instanceof ApiError && error.status === 0) setOnline(false);
        throw error;
      }
    } while (box.list().length);
  }, [adopt]);

  const sync = useCallback(function run() {
    clearTimeout(timer.current);
    enqueue(push).catch(() => {
      // Taps stay in the outbox; try again shortly.
      clearTimeout(timer.current);
      timer.current = setTimeout(run, 15_000);
    });
  }, [enqueue, push]);

  const record = useCallback(
    (op: { kind: "ADD"; amount: number } | { kind: "UNDO" }) => {
      const journey = latest.current.journey;
      const box = outbox.current;
      if (!journey || !box) return false;
      const at = correctedNow();
      const today = localTime(latest.current.preferences.timezone, at).date;
      const before = withPending(latest.current, box.list(), today);
      const day = buildJourneyView(before.journey!, today).today;
      if (!day) return false;
      if (op.kind === "UNDO" ? !before.canUndo : day.count >= day.target && !journey.allowExtra) return false;
      try {
        box.add({ id: crypto.randomUUID(), journeyId: journey.id, at: at.toISOString(), ...op });
      } catch {
        notify("This device's storage is full, so that repetition couldn't be saved. Free some space and continue.");
        return false;
      }
      setPending(box.list());
      setNow(at);
      clearTimeout(timer.current);
      timer.current = setTimeout(sync, FLUSH_DELAY_MS);
      return true;
    },
    [sync],
  );

  const setPaused = useCallback((value: boolean) => {
    setPausedState(value);
    if (value) localStorage.setItem(PAUSE_KEY, "1");
    else localStorage.removeItem(PAUSE_KEY);
  }, []);

  const mutate = useCallback(
    (path: string, method: string, data?: unknown) =>
      enqueue(async () => {
        if (outbox.current?.list().length) await push();
        const next = await api<Snapshot>(path, method, data);
        adopt(next, true);
        return next;
      }),
    [adopt, enqueue, push],
  );

  useEffect(() => {
    outbox.current = new Outbox(localStorage);
    // Opened offline, the cached page can be older than the last sync.
    let cached: Snapshot | null = null;
    try {
      cached = JSON.parse(localStorage.getItem(CACHE_KEY) ?? "null");
    } catch {}
    adopt(cached && cached.serverNow > initial.serverNow ? cached : initial, false);
    setPausedState(localStorage.getItem(PAUSE_KEY) === "1");
    sync();

    const refresh = () => document.visibilityState === "visible" && sync();
    const offline = () => setOnline(false);
    const otherTab = (e: StorageEvent) => {
      if (e.key?.startsWith("sadhana:op:")) setPending(outbox.current!.list());
      if (e.key === PAUSE_KEY) setPausedState(e.newValue === "1");
    };
    const clock = setInterval(() => setNow(new Date(Date.now() + skew.current)), 15_000);
    window.addEventListener("online", sync);
    window.addEventListener("offline", offline);
    window.addEventListener("storage", otherTab);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      clearInterval(clock);
      clearTimeout(timer.current);
      window.removeEventListener("online", sync);
      window.removeEventListener("offline", offline);
      window.removeEventListener("storage", otherTab);
      document.removeEventListener("visibilitychange", refresh);
    };
    // Runs once; later server renders carry nothing newer than sync does.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const local = localTime(snapshot.preferences.timezone, now);

  // Midnight passed while open: fetch the new day.
  useEffect(() => {
    if (outbox.current && local.date !== latest.current.today) sync();
  }, [local.date, sync]);

  const derived = useMemo(() => {
    const merged = withPending(snapshot, pending, local.date);
    return { ...merged, view: merged.journey && buildJourneyView(merged.journey, local.date) };
  }, [snapshot, pending, local.date]);

  const { view } = derived;
  const todayOpen = Boolean(view?.today && view.today.status === "active");
  const upNext = nextReminder({
    settings: snapshot.reminders,
    minute: local.minute,
    todayOpen,
    tomorrowInJourney: Boolean(view && view.phase !== "upcoming" && local.date < view.endDate),
  });

  // While open, nudge the server when a reminder time arrives, in case the
  // scheduler is late. The server decides, and never sends a slot twice.
  const slot = upNext && !upNext.tomorrow ? upNext.slot : null;
  const lastSlot = useRef(slot);
  useEffect(() => {
    const passed = lastSlot.current !== null && lastSlot.current <= local.minute && todayOpen;
    lastSlot.current = slot;
    if (passed) api("/api/reminders/check", "POST").catch(() => {});
  }, [slot, local.minute, todayOpen]);

  useEffect(() => {
    document.documentElement.dataset.theme = snapshot.preferences.theme;
    document.cookie = `sadhana_theme=${snapshot.preferences.theme}; path=/; max-age=31536000; samesite=lax`;
    const ground = getComputedStyle(document.documentElement).getPropertyValue("--ground").trim();
    document.querySelectorAll('meta[name="theme-color"]').forEach((m) => m.setAttribute("content", ground));
  }, [snapshot.preferences.theme]);

  const value: Practice = {
    preferences: snapshot.preferences,
    reminders: snapshot.reminders,
    vapidPublicKey: snapshot.vapidPublicKey,
    today: local.date,
    minute: local.minute,
    journey: derived.journey,
    view,
    canUndo: derived.canUndo,
    upNext,
    waiting: pending.length,
    online,
    paused,
    setPaused,
    count: (amount = 1) => !paused && record({ kind: "ADD", amount }),
    undo: () => record({ kind: "UNDO" }),
    mutate,
    notice,
    notify,
  };
  return <Context.Provider value={value}>{children}</Context.Provider>;
}
