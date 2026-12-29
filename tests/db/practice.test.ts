import { describe, expect, it } from "vitest";
import { buildJourneyView } from "@/lib/journey";
import { db } from "@/server/db";
import { syncOps } from "@/server/practice";
import { getSnapshot } from "@/server/snapshot";
import { actOnSloka, updateSloka } from "@/server/slokas";
import { add, countOn, journeyOf, newJourney, noon, plan, undo } from "./helpers";

const D1 = "2026-01-01";
const D2 = "2026-01-02";
const now = noon(D1);

describe("counting", () => {
  it("adds exactly one per tap", async () => {
    const { userId, journeyId } = await newJourney();
    for (let i = 1; i <= 5; i++) {
      const { snapshot } = await syncOps(userId, [add(journeyId, now)], now);
      expect(countOn(snapshot, D1)).toBe(i);
    }
  });

  it("loses nothing when many devices count at once", async () => {
    const { userId, journeyId } = await newJourney();
    await Promise.all(Array.from({ length: 25 }, () => syncOps(userId, [add(journeyId, now), add(journeyId, now)], now)));
    expect(countOn(await getSnapshot(userId, now), D1)).toBe(50);
    expect(await db().dailyPractice.count({ where: { journeyId } })).toBe(1);
  });

  it("completes the day at the target and refuses more", async () => {
    const { userId, journeyId } = await newJourney({ dailyTarget: 3 });
    await syncOps(userId, [add(journeyId, now), add(journeyId, now)], now);
    expect((await db().dailyPractice.findFirstOrThrow({ where: { journeyId } })).completedAt).toBeNull();
    const { snapshot, results } = await syncOps(userId, [add(journeyId, now), add(journeyId, now)], now);
    expect(results.map((r) => r.outcome)).toEqual(["applied", "capped"]);
    expect(countOn(snapshot, D1)).toBe(3);
    expect((await db().dailyPractice.findFirstOrThrow({ where: { journeyId } })).completedAt).not.toBeNull();
  });

  it("never passes the target under concurrent taps", async () => {
    const { userId, journeyId } = await newJourney({ dailyTarget: 10 });
    await Promise.all(Array.from({ length: 20 }, () => syncOps(userId, [add(journeyId, now)], now)));
    expect(countOn(await getSnapshot(userId, now), D1)).toBe(10);
  });

  it("trims a quick-add to what is left, and counts on if extras are allowed", async () => {
    const capped = await newJourney({ dailyTarget: 100 });
    const r = await syncOps(capped.userId, [add(capped.journeyId, now, 90), add(capped.journeyId, now, 27)], now);
    expect(r.results[1].applied).toBe(10);
    const open = await newJourney({ dailyTarget: 100, allowExtra: true });
    const s = await syncOps(open.userId, [add(open.journeyId, now, 90), add(open.journeyId, now, 27)], now);
    expect(countOn(s.snapshot, D1)).toBe(117);
  });
});

describe("undo", () => {
  it("reverses the last addition by exactly what it applied", async () => {
    const { userId, journeyId } = await newJourney({ dailyTarget: 100 });
    await syncOps(userId, [add(journeyId, now, 90), add(journeyId, now, 27)], now);
    expect(countOn((await syncOps(userId, [undo(journeyId, now)], now)).snapshot, D1)).toBe(90);
    expect(countOn((await syncOps(userId, [undo(journeyId, now)], now)).snapshot, D1)).toBe(0);
    const last = await syncOps(userId, [undo(journeyId, now)], now);
    expect(last.results[0].outcome).toBe("nothing-to-undo");
    expect(countOn(last.snapshot, D1)).toBe(0);
  });

  it("reopens a day that had just been completed", async () => {
    const { userId, journeyId } = await newJourney({ dailyTarget: 2 });
    await syncOps(userId, [add(journeyId, now), add(journeyId, now)], now);
    const { snapshot } = await syncOps(userId, [undo(journeyId, now)], now);
    expect(countOn(snapshot, D1)).toBe(1);
    expect((await db().dailyPractice.findFirstOrThrow({ where: { journeyId } })).completedAt).toBeNull();
    expect(buildJourneyView(journeyOf(snapshot), D1).today!.status).toBe("active");
  });

  it("works on taps from the same batch and from earlier ones together", async () => {
    const { userId, journeyId } = await newJourney();
    await syncOps(userId, [add(journeyId, now, 10)], now);
    const { snapshot } = await syncOps(userId, [add(journeyId, now), undo(journeyId, now), undo(journeyId, now), add(journeyId, now)], now);
    expect(countOn(snapshot, D1)).toBe(1);
    expect(snapshot.slokas[0].recentEvents.filter((e) => e.undoable)).toHaveLength(1);
  });
});

describe("duplicates and offline sync", () => {
  it("applies a retried batch once", async () => {
    const { userId, journeyId } = await newJourney();
    const batch = [add(journeyId, now), add(journeyId, now), undo(journeyId, now), add(journeyId, now)];
    await syncOps(userId, batch, now);
    const retry = await syncOps(userId, [...batch, add(journeyId, now)], now);
    expect(retry.results.map((r) => r.outcome)).toEqual(["duplicate", "duplicate", "duplicate", "duplicate", "applied"]);
    expect(countOn(retry.snapshot, D1)).toBe(3);
  });

  it("applies the same batch once when two tabs send it together", async () => {
    const { userId, journeyId } = await newJourney();
    const batch = [add(journeyId, now), add(journeyId, now)];
    await Promise.all([syncOps(userId, batch, now), syncOps(userId, batch, now), syncOps(userId, batch, now)]);
    expect(countOn(await getSnapshot(userId, now), D1)).toBe(2);
  });

  it("files offline taps under the day they were made", async () => {
    const { userId, journeyId } = await newJourney();
    const lateNight = new Date("2026-01-01T18:29:59Z"); // 23:59:59 IST
    const afterMidnight = new Date("2026-01-01T18:30:01Z"); // 00:00:01 IST
    const { snapshot } = await syncOps(userId, [add(journeyId, lateNight), add(journeyId, lateNight), add(journeyId, afterMidnight)], noon(D2));
    expect(countOn(snapshot, D1)).toBe(2);
    expect(countOn(snapshot, D2)).toBe(1);
  });

  it("ignores a device clock that runs ahead", async () => {
    const { userId, journeyId } = await newJourney();
    const { snapshot } = await syncOps(userId, [add(journeyId, noon("2026-03-01"))], now);
    expect(countOn(snapshot, D1)).toBe(1);
  });

  it("rejects taps for another journey or outside its dates", async () => {
    const { userId, journeyId } = await newJourney({ totalDays: 1 });
    const { results } = await syncOps(userId, [add("other", now), add(journeyId, noon(D2))], noon(D2));
    expect(results.map((r) => r.outcome)).toEqual(["rejected", "rejected"]);
  });
});

describe("day rollover", () => {
  it("starts the next day at zero and leaves the shortfall visible", async () => {
    const { userId, journeyId } = await newJourney();
    await syncOps(userId, [add(journeyId, now, 350)], now);
    const next = await getSnapshot(userId, noon(D2));
    expect(next.today).toBe(D2);
    const view = buildJourneyView(journeyOf(next), next.today);
    expect(view.today).toMatchObject({ day: 2, count: 0, status: "active" });
    expect(view.days[0]).toMatchObject({ count: 350, status: "incomplete" });
  });
});

describe("reset today", () => {
  it("clears only today, and late retries stay ignored", async () => {
    const { userId, slokaId, journeyId } = await newJourney();
    await syncOps(userId, [add(journeyId, now, 100)], now);
    const today = noon(D2);
    const tap = add(journeyId, today, 27);
    await syncOps(userId, [tap], today);
    const snapshot = await actOnSloka(userId, slokaId, { action: "reset-today" }, today);
    expect(countOn(snapshot, D1)).toBe(100);
    expect(countOn(snapshot, D2)).toBe(0);
    const retry = await syncOps(userId, [tap, undo(journeyId, today)], today);
    expect(retry.results.map((r) => r.outcome)).toEqual(["duplicate", "nothing-to-undo"]);
    expect(countOn(retry.snapshot, D2)).toBe(0);
  });
});

describe("changing the target mid-journey", () => {
  it("applies from today and leaves past days alone", async () => {
    const { userId, slokaId, journeyId } = await newJourney({ dailyTarget: 100 });
    await syncOps(userId, [add(journeyId, now, 100)], now);
    const today = noon(D2);
    await syncOps(userId, [add(journeyId, today, 60)], today);
    const lowered = await updateSloka(userId, slokaId, { plan: { ...plan, dailyTarget: 50 } }, today);
    let view = buildJourneyView(journeyOf(lowered), D2);
    expect(view.days.slice(0, 2).map((d) => [d.status, d.count, d.target])).toEqual([
      ["completed", 100, 100],
      ["completed", 60, 50],
    ]);
    const raised = await updateSloka(userId, slokaId, { plan: { ...plan, dailyTarget: 200 } }, today);
    view = buildJourneyView(journeyOf(raised), D2);
    expect(view.days[0].status).toBe("completed");
    expect(view.today).toMatchObject({ status: "active", count: 60, target: 200 });
  });
});
