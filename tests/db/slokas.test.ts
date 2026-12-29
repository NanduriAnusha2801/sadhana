import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { buildJourneyView } from "@/lib/journey";
import { db } from "@/server/db";
import { syncOps } from "@/server/practice";
import { actOnSloka, createSloka, deleteArchivedJourney, deleteSloka, listHistory, updateSloka } from "@/server/slokas";
import { getSnapshot } from "@/server/snapshot";
import { REMINDER_DEFAULTS } from "@/lib/defaults";
import { add, addSloka, countOn, journeyOf, newJourney, newUser, noon, plan, undo } from "./helpers";

const D1 = "2026-01-01";
const now = noon(D1);
const later = noon("2026-01-03");

async function three() {
  const userId = await newUser();
  const a = await addSloka(userId, "Hanuman Chalisa", { dailyTarget: 100 });
  const b = await addSloka(userId, "Shiva Panchakshari", { dailyTarget: 1000, totalDays: 21, startDate: "2026-01-05" });
  const c = await addSloka(userId, "Vishnu Sahasranama", { dailyTarget: 11, totalDays: 30, startDate: "2026-01-10" });
  return { userId, a, b, c };
}

describe("several slokas side by side", () => {
  it("keeps targets, lengths and start dates independent", async () => {
    const { userId, a, b, c } = await three();
    const s = await getSnapshot(userId, noon("2026-01-06"));
    const view = (id: string) => buildJourneyView(journeyOf(s, id), s.today);
    expect([a, b, c].map((x) => [view(x.slokaId).phase, view(x.slokaId).dayNumber])).toEqual([["active", 6], ["active", 2], ["upcoming", 0]]);
    expect([a, b, c].map((x) => [journeyOf(s, x.slokaId).dailyTarget, journeyOf(s, x.slokaId).totalDays])).toEqual([[100, 45], [1000, 21], [11, 30]]);
  });

  it("counts, completes and undoes one without touching the others", async () => {
    const { userId, a, b } = await three();
    const day = noon("2026-01-05");
    await syncOps(userId, [add(b.journeyId, day, 7)], day);
    let s = (await syncOps(userId, [add(a.journeyId, day, 100), add(a.journeyId, day)], day)).snapshot;
    expect([countOn(s, "2026-01-05", a.slokaId), countOn(s, "2026-01-05", b.slokaId)]).toEqual([100, 7]);
    s = (await syncOps(userId, [undo(b.journeyId, day)], day)).snapshot;
    expect([countOn(s, "2026-01-05", a.slokaId), countOn(s, "2026-01-05", b.slokaId)]).toEqual([100, 0]);
  });

  it("files a mixed offline batch under the right slokas and days, once", async () => {
    const { userId, a, b } = await three();
    const night = new Date("2026-01-05T18:29:00Z");
    const next = new Date("2026-01-05T18:31:00Z");
    const batch = [add(a.journeyId, night), add(b.journeyId, night), add(a.journeyId, next), undo(b.journeyId, night), add(b.journeyId, night, 5), add(a.journeyId, next)];
    const at = noon("2026-01-06");
    await Promise.all([syncOps(userId, batch, at), syncOps(userId, batch, at)]);
    const s = await getSnapshot(userId, at);
    expect([countOn(s, "2026-01-05", a.slokaId), countOn(s, "2026-01-06", a.slokaId)]).toEqual([1, 2]);
    expect([countOn(s, "2026-01-05", b.slokaId), countOn(s, "2026-01-06", b.slokaId)]).toEqual([5, 0]);
  });

  it("refuses a tap whose sloka and journey don't match, or before its start", async () => {
    const { userId, a, b, c } = await three();
    const { results } = await syncOps(userId, [{ ...add(a.journeyId, now), slokaId: b.slokaId }, add(c.journeyId, now)], now);
    expect(results.map((r) => r.outcome)).toEqual(["rejected", "rejected"]);
  });

  it("never lets one person's request reach another's sloka", async () => {
    const mine = await newJourney();
    const theirs = await newJourney();
    expect((await syncOps(mine.userId, [add(theirs.journeyId, now)], now)).results[0].outcome).toBe("rejected");
    await expect(deleteSloka(mine.userId, theirs.slokaId)).rejects.toThrow("no longer exists");
    await expect(actOnSloka(mine.userId, theirs.slokaId, { action: "reset-today" })).rejects.toThrow("no longer exists");
  });

  it("resets, restarts, archives and deletes one at a time", async () => {
    const userId = await newUser();
    const [a, b, c] = [await addSloka(userId, "A"), await addSloka(userId, "B"), await addSloka(userId, "C")];
    await syncOps(userId, [a, b, c].map((x) => add(x.journeyId, now, 50)), now);
    let s = await actOnSloka(userId, a.slokaId, { action: "reset-today" }, now);
    expect([a, b, c].map((x) => countOn(s, D1, x.slokaId))).toEqual([0, 50, 50]);
    s = await actOnSloka(userId, a.slokaId, { action: "restart", plan, previous: "archive" }, now);
    expect([b, c].map((x) => countOn(s, D1, x.slokaId))).toEqual([50, 50]);
    s = await actOnSloka(userId, b.slokaId, { action: "archive" }, now);
    expect(s.slokas.map((x) => x.name)).toEqual(["A", "C"]);
    // C is deleted while it still has taps waiting on a device.
    const waiting = [add(c.journeyId, now), add(journeyOf(s, a.slokaId).id, now)];
    await deleteSloka(userId, c.slokaId, now);
    const synced = await syncOps(userId, waiting, now);
    expect(synced.results.map((r) => r.outcome)).toEqual(["rejected", "applied"]);
    const history = await listHistory(userId);
    expect(history.map((h) => [h.name, h.archived, h.earlier.map((j) => j.records.map((r) => r.count))])).toEqual([["A", false, [[0]]], ["B", true, [[50]]]]);
  });

  it("adds a sloka once when the request is retried", async () => {
    const userId = await newUser();
    const input = { id: randomUUID(), details: { name: "Om", text: "", script: "SANSKRIT" as const, description: "", icon: "om" as const }, plan, reminders: REMINDER_DEFAULTS };
    await Promise.all([createSloka(userId, input, now), createSloka(userId, input, now)]);
    expect(await db().journey.count({ where: { slokaId: input.id } })).toBe(1);
  });
});

describe("restarting", () => {
  it("archives the old journey with its counts and starts fresh", async () => {
    const { userId, slokaId, journeyId } = await newJourney();
    await syncOps(userId, [add(journeyId, now, 500)], now);
    const s = await actOnSloka(userId, slokaId, { action: "restart", previous: "archive", plan: { ...plan, totalDays: 21, dailyTarget: 108, startDate: "2026-01-03" } }, later);
    expect(journeyOf(s)).toMatchObject({ totalDays: 21, dailyTarget: 108, records: [] });
    const [{ earlier }] = await listHistory(userId, slokaId);
    expect(earlier[0]).toMatchObject({ id: journeyId, archivedOn: "2026-01-03", records: [{ count: 500 }] });
    expect(buildJourneyView(earlier[0], "2026-06-01")).toMatchObject({ totalRepetitions: 500, incompleteDays: 1, missedDays: 2 });
    expect((await syncOps(userId, [add(journeyId, later)], later)).results[0].outcome).toBe("rejected");
  });

  it("deletes the old journey only when asked to", async () => {
    const { userId, slokaId, journeyId } = await newJourney();
    await actOnSloka(userId, slokaId, { action: "restart", plan, previous: "delete" }, later);
    expect(await db().journey.findUnique({ where: { id: journeyId } })).toBeNull();
  });

  it("keeps a single active journey per sloka under concurrent restarts", async () => {
    const { userId, slokaId } = await newJourney();
    await Promise.all(Array.from({ length: 5 }, () => actOnSloka(userId, slokaId, { action: "restart", plan, previous: "archive" }, now)));
    expect(await db().journey.count({ where: { slokaId, status: "ACTIVE" } })).toBe(1);
    expect(await db().journey.count({ where: { slokaId } })).toBe(6);
  });

  it("brings an archived sloka back, and can delete an earlier journey but not the current one", async () => {
    const { userId, slokaId, journeyId } = await newJourney();
    await expect(deleteArchivedJourney(userId, journeyId)).rejects.toThrow("no longer exists");
    await actOnSloka(userId, slokaId, { action: "archive" }, now);
    await expect(actOnSloka(userId, slokaId, { action: "pause" }, now)).rejects.toThrow("archived");
    const s = await actOnSloka(userId, slokaId, { action: "restart", plan, previous: "archive" }, now);
    expect(s.slokas).toHaveLength(1);
    await deleteArchivedJourney(userId, journeyId);
    expect((await listHistory(userId, slokaId))[0].earlier).toEqual([]);
  });
});

describe("changing a journey in progress", () => {
  it("keeps every count when the plan changes", async () => {
    const { userId, slokaId, journeyId } = await newJourney();
    await syncOps(userId, [add(journeyId, later, 40)], later);
    const s = await updateSloka(userId, slokaId, { plan: { ...plan, totalDays: 60, dailyTarget: 10 } }, noon("2026-01-04"));
    expect(journeyOf(s).records).toEqual([{ date: "2026-01-03", count: 40, target: 1000 }]);
  });

  it("refuses dates that would hide a practised day", async () => {
    const { userId, slokaId, journeyId } = await newJourney();
    await syncOps(userId, [add(journeyId, later, 40)], later);
    await expect(updateSloka(userId, slokaId, { plan: { ...plan, totalDays: 2 } }, later)).rejects.toThrow("leave out");
    await expect(updateSloka(userId, slokaId, { plan: { ...plan, startDate: "2026-01-04" } }, later)).rejects.toThrow("leave out");
  });

  it("extends from today when the journey had already ended", async () => {
    const { userId, slokaId } = await newJourney({ totalDays: 3 });
    const today = "2026-01-10";
    const s = await actOnSloka(userId, slokaId, { action: "extend", days: 2 }, noon(today));
    expect(buildJourneyView(journeyOf(s), today)).toMatchObject({ phase: "active", dayNumber: 4, endDate: "2026-01-11", missedDays: 3, today: { day: 4, date: today } });
  });
});

describe("pausing", () => {
  it("passes over paused days instead of missing them, and accepts taps made elsewhere", async () => {
    const { userId, slokaId, journeyId } = await newJourney({ totalDays: 5, dailyTarget: 10 });
    await syncOps(userId, [add(journeyId, now, 10)], now);
    await actOnSloka(userId, slokaId, { action: "pause" }, noon("2026-01-02"));
    const paused = await getSnapshot(userId, noon("2026-01-08"));
    expect(buildJourneyView(journeyOf(paused), "2026-01-08")).toMatchObject({ paused: true, today: null, missedDays: 0, currentStreak: 1, endDate: "2026-01-12" });
    // Chanted offline on the 4th, before this device heard of the pause.
    await syncOps(userId, [add(journeyId, noon("2026-01-04"), 10)], noon("2026-01-08"));
    const s = await actOnSloka(userId, slokaId, { action: "resume" }, noon("2026-01-09"));
    const view = buildJourneyView(journeyOf(s), "2026-01-09");
    expect(view.days.map((d) => d.date)).toEqual(["2026-01-01", "2026-01-04", "2026-01-09", "2026-01-10", "2026-01-11"]);
    expect(view).toMatchObject({ paused: false, dayNumber: 3, completedDays: 2, missedDays: 0 });
  });

  it("leaves no trace when resumed the same day", async () => {
    const { userId, slokaId, journeyId } = await newJourney();
    await actOnSloka(userId, slokaId, { action: "pause" }, now);
    await actOnSloka(userId, slokaId, { action: "resume" }, now);
    expect(await db().journeyPause.count({ where: { journeyId } })).toBe(0);
  });
});
