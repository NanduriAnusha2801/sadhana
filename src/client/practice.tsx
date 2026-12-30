"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { localTime } from "@/lib/dates";
import { acceptsDate, buildJourneyView, type JourneyView } from "@/lib/journey";
import { nextReminder } from "@/lib/reminders";
import type { CountOp, Preferences, SecurityState, SlokaData, Snapshot, SyncResult } from "@/lib/types";
import { ApiError, api, LOCKED_EVENT } from "./api";
import { Outbox, withPending } from "./outbox";

const CACHE_KEY = "sadhana:snapshot:2";
const LOCK_KEY = "sadhana:locked";
/** Set once this device has shown a sloka, so an empty app isn't taken for a new one. */
export const STARTED_KEY = "sadhana:started";
const FLUSH_DELAY_MS = 400;
const BATCH = 200;

/** A sloka with everything derived for showing it now. */
export interface SlokaView extends SlokaData {
  view: JourneyView;
  canUndo: boolean;
  upNext: { slot: number; tomorrow: boolean } | null;
}

/** Drops this device's readable copy of the practice. Waiting taps stay. */
export function forgetCopies() {
  localStorage.removeItem(CACHE_KEY);
  navigator.serviceWorker?.controller?.postMessage({ type: "forget" });
}

interface Practice {
  preferences: Preferences;
  security: SecurityState;
  vapidPublicKey: string | null;
  today: string;
  /** Minutes after local midnight, refreshed as time passes. */
  minute: number;
  /** Slokas in practice, oldest first. */
  slokas: SlokaView[];
  /** Taps the server hasn't confirmed yet. */
  waiting: number;
  online: boolean;
  locked: boolean;
  /** Signs this device out and hides everything. */
  lock: () => void;
  /** Counts for exactly this sloka. Returns false when nothing was counted. */
  count: (slokaId: string, amount?: number) => boolean;
  undo: (slokaId: string) => boolean;
  /** Runs a server change after all waiting taps are saved. */
  mutate: (path: string, method: string, data?: unknown) => Promise<Snapshot>;
  /** Deletes one sloka for good, with everything this device holds for it. */
  deleteSloka: (id: string, name: string) => Promise<void>;
  /** A passing confirmation. */
  toast: string | null;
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
  const [locked, setLocked] = useState(false);
  const [notice, notify] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const outbox = useRef<Outbox | null>(null);
  const latest = useRef(snapshot);
  const skew = useRef(0);
  const chain = useRef<Promise<unknown>>(Promise.resolve());
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  const correctedNow = () => new Date(Date.now() + skew.current);

  const adopt = useCallback((next: Snapshot, measuredNow: boolean) => {
    if (measuredNow) skew.current = Date.parse(next.serverNow) - Date.now();
    if (next.security.viaRecovery === null) next.security.viaRecovery = latest.current.security.viaRecovery;
    latest.current = next;
    setSnapshot(next);
    setPending(outbox.current?.list() ?? []);
    setNow(new Date(Date.now() + skew.current));
    if (localStorage.getItem(LOCK_KEY)) return; // a reply landing after locking
    try {
      if (next.slokas.length) localStorage.setItem(STARTED_KEY, "1");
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
    if (!box || localStorage.getItem(LOCK_KEY)) return;
    do {
      const ops = box.list().slice(0, BATCH);
      try {
        if (!ops.length) {
          adopt(await api<Snapshot>("/api/today"), true);
        } else {
          const { snapshot: next, results } = await api<SyncResult>("/api/practice/sync", "POST", { ops });
          box.remove(results.map((r) => r.id));
          const lost = results.filter((r) => r.outcome === "rejected").length;
          if (lost) notify(`${lost} saved ${lost === 1 ? "repetition was" : "repetitions were"} for a journey that has since been restarted, archived or deleted, so ${lost === 1 ? "it wasn't" : "they weren't"} added.`);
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
    (slokaId: string, op: { kind: "ADD"; amount: number } | { kind: "UNDO" }) => {
      const sloka = latest.current.slokas.find((s) => s.id === slokaId);
      const box = outbox.current;
      if (!sloka || !box || localStorage.getItem(LOCK_KEY)) return false;
      const at = correctedNow();
      const { timezone } = latest.current.preferences;
      const today = localTime(timezone, at).date;
      const { journey, canUndo } = withPending(sloka, box.list(), timezone, latest.current.today, today);
      if (!acceptsDate(journey, today, today)) return false;
      const day = journey.records.find((r) => r.date === today) ?? { count: 0, target: journey.dailyTarget };
      if (op.kind === "UNDO" ? !canUndo : day.count >= day.target && !journey.allowExtra) return false;
      try {
        box.add({ id: crypto.randomUUID(), slokaId, journeyId: journey.id, at: at.toISOString(), ...op });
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

  const lock = useCallback(() => {
    localStorage.setItem(LOCK_KEY, "1");
    forgetCopies();
    setLocked(true);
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

  const deleteSloka = useCallback(
    async (id: string, name: string) => {
      const journeyId = latest.current.slokas.find((s) => s.id === id)?.journey.id;
      try {
        await mutate(`/api/slokas/${id}`, "DELETE", { confirm: true });
      } catch (error) {
        // Already deleted: elsewhere, or by a request whose reply was lost.
        if (!(error instanceof ApiError && error.status === 404)) throw error;
        await enqueue(push);
      }
      // Anything tapped while the request was on its way goes with it.
      outbox.current?.removeSloka(id, journeyId);
      setPending(outbox.current?.list() ?? []);
      if (journeyId) localStorage.removeItem(`sadhana:paused:${journeyId}`);
      setToast(`${name} deleted.`);
      // Reminders already on this screen would open a mala that is gone.
      void navigator.serviceWorker
        ?.getRegistration()
        .then((r) => r?.getNotifications({ tag: `sadhana-${id}` }))
        .then((shown) => shown?.forEach((n) => n.close()))
        .catch(() => {});
    },
    [enqueue, mutate, push],
  );

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 5000);
    return () => clearTimeout(timer);
  }, [toast]);

  useEffect(() => {
    outbox.current = new Outbox(localStorage);
    localStorage.removeItem("sadhana:snapshot"); // written by the single-sloka version
    // Opened offline, the cached page can be older than the last sync.
    let cached: Snapshot | null = null;
    try {
      cached = JSON.parse(localStorage.getItem(CACHE_KEY) ?? "null");
    } catch {}
    adopt(cached && cached.serverNow > initial.serverNow ? cached : initial, false);
    // The server sent this page, so this device is signed in unless it locked
    // itself while offline; the lock screen then finishes signing it out.
    setLocked(localStorage.getItem(LOCK_KEY) !== null);
    sync();

    const refresh = () => document.visibilityState === "visible" && sync();
    const offline = () => setOnline(false);
    const otherTab = (e: StorageEvent) => {
      if (e.key?.startsWith("sadhana:op:")) setPending(outbox.current!.list());
      if (e.key === LOCK_KEY) setLocked(e.newValue !== null);
    };
    const clock = setInterval(() => setNow(new Date(Date.now() + skew.current)), 15_000);
    window.addEventListener(LOCKED_EVENT, lock);
    window.addEventListener("online", sync);
    window.addEventListener("offline", offline);
    window.addEventListener("storage", otherTab);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      clearInterval(clock);
      clearTimeout(timer.current);
      window.removeEventListener(LOCKED_EVENT, lock);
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

  const slokas = useMemo(
    () =>
      snapshot.slokas.map((sloka): SlokaView => {
        const merged = withPending(sloka, pending, snapshot.preferences.timezone, snapshot.today, local.date);
        const view = buildJourneyView(merged.journey, local.date);
        const upNext = nextReminder({
          settings: sloka.reminders,
          minute: local.minute,
          todayOpen: !view.paused && view.today?.status === "active",
          tomorrowInJourney: !view.paused && view.phase !== "upcoming" && local.date < view.endDate,
        });
        return { ...merged, view, upNext };
      }),
    [snapshot, pending, local.date, local.minute],
  );

  // While open, nudge the server when a reminder time arrives, in case the
  // scheduler is late. The server decides, and never sends a slot twice.
  const slots = slokas.flatMap((s) => (s.upNext && !s.upNext.tomorrow ? [s.upNext.slot] : []));
  const slot = slots.length ? Math.min(...slots) : null;
  const lastSlot = useRef(slot);
  useEffect(() => {
    const passed = lastSlot.current !== null && lastSlot.current <= local.minute;
    lastSlot.current = slot;
    if (passed) api("/api/reminders/check", "POST").catch(() => {});
  }, [slot, local.minute]);

  useEffect(() => {
    document.documentElement.dataset.theme = snapshot.preferences.theme;
    document.cookie = `sadhana_theme=${snapshot.preferences.theme}; path=/; max-age=31536000; samesite=lax`;
    const ground = getComputedStyle(document.documentElement).getPropertyValue("--ground").trim();
    document.querySelectorAll('meta[name="theme-color"]').forEach((m) => m.setAttribute("content", ground));
  }, [snapshot.preferences.theme]);

  const value: Practice = {
    preferences: snapshot.preferences,
    security: snapshot.security,
    vapidPublicKey: snapshot.vapidPublicKey,
    today: local.date,
    minute: local.minute,
    slokas,
    waiting: pending.length,
    online,
    locked,
    lock,
    count: (slokaId, amount = 1) => record(slokaId, { kind: "ADD", amount }),
    undo: (slokaId) => record(slokaId, { kind: "UNDO" }),
    mutate,
    deleteSloka,
    toast,
    notice,
    notify,
  };
  return <Context.Provider value={value}>{children}</Context.Provider>;
}
