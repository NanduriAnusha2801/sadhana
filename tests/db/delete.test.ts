import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { db } from "@/server/db";
import { syncOps } from "@/server/practice";
import { runReminders } from "@/server/reminders";
import { actOnSloka, deleteSloka, listHistory } from "@/server/slokas";
import { getSnapshot } from "@/server/snapshot";
import { add, addSloka, countOn, newUser, noon, plan } from "./helpers";

const D = "2026-01-01";
const now = noon(D);

/** Every row belonging to one sloka, table by table. */
async function rowsOf(slokaId: string) {
  const journey = { slokaId };
  return {
    slokas: await db().sloka.count({ where: { id: slokaId } }),
    journeys: await db().journey.count({ where: journey }),
    pauses: await db().journeyPause.count({ where: { journey } }),
    days: await db().dailyPractice.count({ where: { journey } }),
    events: await db().countEvent.count({ where: { practice: { journey } } }),
    reminders: await db().slokaReminder.count({ where: { slokaId } }),
    deliveries: await db().reminderDelivery.count({ where: { slokaId } }),
  };
}
const nothing = { slokas: 0, journeys: 0, pauses: 0, days: 0, events: 0, reminders: 0, deliveries: 0 };

/** Two slokas alike, each with an earlier journey, counts, a pause and a sent reminder. */
async function two() {
  const userId = await newUser();
  await db().pushSubscription.create({ data: { userId, endpoint: `https://push.test/${randomUUID()}`, p256dh: "x", auth: "y" } });
  const made = [];
  for (const name of ["Going", "Staying"]) {
    const { slokaId, journeyId } = await addSloka(userId, name);
    await syncOps(userId, [add(journeyId, now, 30)], now);
    const s = await actOnSloka(userId, slokaId, { action: "restart", plan, previous: "archive" }, now);
    const current = s.slokas.find((x) => x.id === slokaId)!.journey.id;
    await syncOps(userId, [add(current, now, 7)], now);
    made.push({ slokaId, journeyId: current });
  }
  await runReminders({ now: new Date("2026-01-01T04:35:00Z"), userId, send: async () => {} });
  for (const { slokaId } of made) await actOnSloka(userId, slokaId, { action: "pause" }, now);
  return { userId, going: made[0], staying: made[1] };
}

describe("deleting a sloka", () => {
  it("erases every record of it and none of another's", async () => {
    const { userId, going, staying } = await two();
    const full = { slokas: 1, journeys: 2, pauses: 1, days: 2, events: 2, reminders: 1, deliveries: 1 };
    expect(await rowsOf(going.slokaId)).toEqual(full);
    const before = await listHistory(userId, staying.slokaId);

    const snapshot = await deleteSloka(userId, going.slokaId, now);

    expect(await rowsOf(going.slokaId)).toEqual(nothing);
    expect(await rowsOf(staying.slokaId)).toEqual(full);
    expect(await listHistory(userId, staying.slokaId)).toEqual(before);
    expect(snapshot.slokas.map((s) => s.name)).toEqual(["Staying"]);
    expect(countOn(snapshot, D)).toBe(7);
    // The device stays registered for the slokas that remain.
    expect(await db().pushSubscription.count({ where: { userId } })).toBe(1);
  });

  it.each([
    ["active", async () => {}],
    ["paused", (userId: string, id: string) => actOnSloka(userId, id, { action: "pause" }, now)],
    ["archived", (userId: string, id: string) => actOnSloka(userId, id, { action: "archive" }, now)],
    ["completed", async (userId: string, id: string) => {
      const [journey] = await db().journey.findMany({ where: { slokaId: id } });
      await syncOps(userId, [add(journey.id, now, 1000)], now);
    }],
  ])("works for one that is %s, even the last one", async (_state, prepare) => {
    const userId = await newUser();
    const { slokaId } = await addSloka(userId, "Only", { totalDays: 1 });
    await prepare(userId, slokaId);
    expect((await deleteSloka(userId, slokaId, now)).slokas).toEqual([]);
    expect(await rowsOf(slokaId)).toEqual(nothing);
    expect(await listHistory(userId)).toEqual([]);
  });

  it("can't be undone by taps arriving late from another device", async () => {
    const { userId, going, staying } = await two();
    const late = [add(going.journeyId, now), { ...add(going.journeyId, now), slokaId: going.slokaId }, { ...add(staying.journeyId, now), slokaId: going.slokaId }, add(staying.journeyId, now)];
    await deleteSloka(userId, going.slokaId, now);
    const { results } = await syncOps(userId, late, now);
    expect(results.map((r) => r.outcome)).toEqual(["rejected", "rejected", "rejected", "applied"]);
    expect(await rowsOf(going.slokaId)).toEqual(nothing);
    expect(countOn(await getSnapshot(userId, now), D)).toBe(8);
  });

  it("holds up when taps and a second delete arrive at the same moment", async () => {
    const { userId, going, staying } = await two();
    const results = await Promise.allSettled([
      syncOps(userId, [add(going.journeyId, now), add(staying.journeyId, now)], now),
      deleteSloka(userId, going.slokaId, now),
      deleteSloka(userId, going.slokaId, now),
      syncOps(userId, [add(going.journeyId, now), add(staying.journeyId, now)], now),
    ]);
    expect(results.filter((r) => r.status === "rejected").map((r) => r.reason.status)).toEqual([404]);
    expect(await rowsOf(going.slokaId)).toEqual(nothing);
    expect(countOn(await getSnapshot(userId, now), D)).toBe(9);
  });

  it("refuses someone else's sloka", async () => {
    const { going } = await two();
    await expect(deleteSloka(await newUser(), going.slokaId, now)).rejects.toMatchObject({ status: 404 });
    expect((await rowsOf(going.slokaId)).slokas).toBe(1);
  });
});
