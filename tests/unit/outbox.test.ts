import { randomUUID } from "node:crypto";
import { beforeEach, describe, expect, it } from "vitest";
import { Outbox, withPending } from "@/client/outbox";
import { REMINDER_DEFAULTS } from "@/lib/defaults";
import type { CountOp, SlokaData } from "@/lib/types";

class MemoryStorage {
  map = new Map<string, string>();
  get length() { return this.map.size; }
  key(i: number) { return [...this.map.keys()][i] ?? null; }
  getItem(k: string) { return this.map.get(k) ?? null; }
  setItem(k: string, v: string) { this.map.set(k, v); }
  removeItem(k: string) { this.map.delete(k); }
}

const D1 = "2026-01-01";
const tap = (at = "2026-01-01T06:00:00Z", amount = 1): CountOp => ({ id: randomUUID(), journeyId: "j", at, kind: "ADD", amount });
const undo = (): CountOp => ({ id: randomUUID(), journeyId: "j", at: "2026-01-01T06:00:00Z", kind: "UNDO" });
const sloka = (count: number, recentEvents: SlokaData["recentEvents"] = [], id = "j"): SlokaData => ({
  id: `sloka-${id}`, name: "x", text: "", script: "SANSKRIT", description: "", icon: "om",
  reminders: REMINDER_DEFAULTS,
  recentEvents,
  journey: { id, totalDays: 45, dailyTarget: 100, allowExtra: false, startDate: D1, archivedOn: null, pauses: [], records: [{ date: D1, count, target: 100 }] },
});
const merge = (s: SlokaData, ops: CountOp[], today = D1) => withPending(s, ops, "Asia/Kolkata", D1, today);
const shown = (s: SlokaData, ops: CountOp[], today = D1) => merge(s, ops, today).journey.records.find((r) => r.date === today)?.count ?? 0;

let store: MemoryStorage;
beforeEach(() => void (store = new MemoryStorage()));

describe("offline outbox", () => {
  it("survives closing the app and keeps tap order", () => {
    const ops = Array.from({ length: 30 }, () => tap());
    const box = new Outbox(store);
    ops.forEach((op) => box.add(op));
    expect(new Outbox(store).list().map((o) => o.id)).toEqual(ops.map((o) => o.id));
  });
  it("removes only confirmed taps", () => {
    const box = new Outbox(store);
    const [a, b] = [tap(), tap()];
    box.add(a);
    box.add(b);
    box.remove([a.id]);
    expect(box.list()).toEqual([b]);
  });
});

describe("optimistic count", () => {
  it("shows waiting taps, stops at the target and undoes locally", () => {
    expect(shown(sloka(10), [tap(), tap()])).toBe(12);
    expect(shown(sloka(99), [tap(), tap()])).toBe(100);
    expect(shown(sloka(10), [tap(), undo()])).toBe(10);
    expect(shown(sloka(27, [{ id: "a", applied: 27, undoable: true }]), [undo()])).toBe(0);
  });
  it("does not double count a tap whose confirmation was lost", () => {
    const t = tap();
    expect(shown(sloka(11, [{ id: t.id, applied: 1, undoable: true }]), [t])).toBe(11);
  });
  it("keeps offline taps on their own side of midnight", () => {
    const ops = [tap("2026-01-01T18:29:00Z"), tap("2026-01-01T18:31:00Z")];
    const merged = merge(sloka(5), ops, "2026-01-02");
    expect(merged.journey.records.map((r) => [r.date, r.count])).toEqual([[D1, 6], ["2026-01-02", 1]]);
    expect(merged.canUndo).toBe(true);
  });
  it("gives each sloka only its own waiting taps", () => {
    const other = { ...tap(), journeyId: "k" };
    const ops = [tap(), other, tap(), { ...undo(), journeyId: "k" }, { ...tap(), journeyId: "k" }];
    expect(shown(sloka(10), ops)).toBe(12);
    expect(shown(sloka(50, [], "k"), ops)).toBe(51);
  });

  it("forgets only the deleted sloka's waiting taps, including ones saved before slokas had ids", () => {
    const box = new Outbox(store);
    const theirs = { ...tap(), slokaId: "b", journeyId: "k" };
    for (const op of [{ ...tap(), slokaId: "a" }, theirs, tap(), { ...undo(), slokaId: "a" }]) box.add(op);
    box.removeSloka("a", "j");
    expect(box.list()).toEqual([theirs]);
  });
});
