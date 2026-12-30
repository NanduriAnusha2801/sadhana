import { randomUUID } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { db } from "@/server/db";
import type { SendPush } from "@/server/push";
import { syncOps } from "@/server/practice";
import { runReminders } from "@/server/reminders";
import { actOnSloka, deleteSloka } from "@/server/slokas";
import { add, addSloka, newJourney, undo } from "./helpers";

/** An instant in Kolkata. */
const ist = (date: string, time: string) => new Date(`${date}T${time}:00+05:30`);
const D = "2026-01-01";

async function setup(devices = 1) {
  const j = await newJourney({ dailyTarget: 5 });
  for (let i = 0; i < devices; i++)
    await db().pushSubscription.create({ data: { userId: j.userId, endpoint: `https://push.test/${randomUUID()}`, p256dh: "x", auth: "y" } });
  const send = vi.fn<SendPush>(async () => {});
  const run = (now: Date) => runReminders({ now, userId: j.userId, send });
  return { ...j, send, run };
}
const httpError = (statusCode: number) => Object.assign(new Error("push"), { statusCode });

describe("scheduled reminders", () => {
  it("sends each slot once, however often the scheduler fires", async () => {
    const { run, send } = await setup();
    await Promise.all([run(ist(D, "10:01")), run(ist(D, "10:01")), run(ist(D, "10:01"))]);
    await run(ist(D, "10:15"));
    expect(send).toHaveBeenCalledTimes(1);
    await run(ist(D, "13:00"));
    expect(send).toHaveBeenCalledTimes(2);
  });

  it("stays quiet before the first slot and long after a missed one", async () => {
    const { run, send } = await setup();
    await run(ist(D, "06:59"));
    await run(ist(D, "09:00"));
    expect(send).not.toHaveBeenCalled();
  });

  it("stops at the target, resumes after an undo and again the next day", async () => {
    const { run, send, userId, journeyId } = await setup();
    const t = ist(D, "09:55");
    await syncOps(userId, [add(journeyId, t, 5)], t);
    expect((await run(ist(D, "10:00"))).outcomes).toEqual({ "target-reached": 1 });
    await syncOps(userId, [undo(journeyId, t)], t);
    await run(ist(D, "10:05"));
    expect(send).toHaveBeenCalledTimes(1);
    await syncOps(userId, [add(journeyId, t, 5)], ist(D, "10:06"));
    await run(ist(D, "13:00"));
    expect(send).toHaveBeenCalledTimes(1);
    await run(ist("2026-01-02", "07:00"));
    expect(send).toHaveBeenCalledTimes(2);
  });

  it("does nothing outside the journey", async () => {
    const { run, send } = await setup();
    await run(ist("2025-12-31", "10:00"));
    await run(ist("2026-02-15", "10:00"));
    expect(send).not.toHaveBeenCalled();
  });

  it("drops expired subscriptions and still reaches the others", async () => {
    const { run, send, userId } = await setup(2);
    send.mockRejectedValueOnce(httpError(410));
    expect((await run(ist(D, "10:00"))).outcomes).toEqual({ sent: 1 });
    expect(await db().pushSubscription.count({ where: { userId } })).toBe(1);
  });

  it("retries a slot whose delivery failed, then gives up", async () => {
    const { run, send, userId } = await setup();
    send.mockRejectedValue(httpError(503));
    for (const time of ["10:00", "10:05", "10:10", "10:15", "10:20"]) await run(ist(D, time));
    expect(send).toHaveBeenCalledTimes(3);
    expect(await db().pushSubscription.findFirst({ where: { userId } })).toMatchObject({ failureCount: 3 });
  });

  it("mentions the right sloka and opens its own mala, even when two are due together", async () => {
    const { run, send, userId, slokaId } = await setup();
    const other = await addSloka(userId, "Hanuman Chalisa", {}, { message: "Time for Hanuman ji" });
    await Promise.all([run(ist(D, "10:00")), run(ist(D, "10:00"))]);
    const sent = send.mock.calls.map(([, m]) => m).sort((a, b) => a.title.localeCompare(b.title));
    expect(sent.map((m) => [m.title, m.url])).toEqual([
      ["Gayatri Mantra", `/practice/${slokaId}`],
      ["Hanuman Chalisa", `/practice/${other.slokaId}`],
    ]);
    expect(sent[1].body).toBe("Time for Hanuman ji");
    expect(sent[0].tag).not.toBe(sent[1].tag);
  });

  it("keeps reminding for one sloka after another is complete", async () => {
    const { run, send, userId, journeyId } = await setup();
    await addSloka(userId, "Hanuman Chalisa");
    const t = ist(D, "09:55");
    await syncOps(userId, [add(journeyId, t, 5)], t);
    expect((await run(ist(D, "10:00"))).outcomes).toEqual({ "target-reached": 1, sent: 1 });
    expect(send.mock.calls[0][1].title).toBe("Hanuman Chalisa");
  });

  it("follows each sloka's own schedule and switch", async () => {
    const { run, send, userId } = await setup();
    await addSloka(userId, "Evening", {}, { mode: "CUSTOM", customTimes: [6 * 60, 20 * 60] });
    await addSloka(userId, "Silent", {}, { enabled: false });
    await run(ist(D, "20:00"));
    expect(send.mock.calls.map(([, m]) => m.title)).toEqual(["Gayatri Mantra", "Evening"]);
    send.mockClear();
    await run(ist("2026-01-02", "06:00"));
    expect(send.mock.calls.map(([, m]) => m.title)).toEqual(["Evening"]);
  });

  it("rests while a sloka is paused, not started or archived", async () => {
    const { run, send, userId, slokaId } = await setup();
    await addSloka(userId, "Later", { startDate: "2026-01-05" });
    const archived = await addSloka(userId, "Old");
    await actOnSloka(userId, archived.slokaId, { action: "archive" }, ist(D, "08:00"));
    await actOnSloka(userId, slokaId, { action: "pause" }, ist(D, "08:00"));
    await run(ist(D, "10:00"));
    expect(send).not.toHaveBeenCalled();
    await actOnSloka(userId, slokaId, { action: "resume" }, ist("2026-01-02", "08:00"));
    await run(ist("2026-01-02", "10:00"));
    expect(send).toHaveBeenCalledTimes(1);
  });

  it("never reminds for a deleted sloka, and keeps reminding for the rest", async () => {
    const { run, send, userId, slokaId } = await setup();
    await addSloka(userId, "Hanuman Chalisa");
    await run(ist(D, "10:00"));
    await deleteSloka(userId, slokaId, ist(D, "10:30"));
    send.mockClear();
    await run(ist(D, "13:00"));
    expect(send.mock.calls.map(([, m]) => m.title)).toEqual(["Hanuman Chalisa"]);
  });

  it("survives a sloka being deleted in the middle of a run", async () => {
    const { run, send, userId } = await setup();
    const going = await addSloka(userId, "Going");
    await addSloka(userId, "Staying");
    send.mockImplementationOnce(async () => void (await deleteSloka(userId, going.slokaId, ist(D, "10:00"))));
    await run(ist(D, "10:00"));
    expect(send.mock.calls.map(([, m]) => m.title)).toEqual(["Gayatri Mantra", "Staying"]);
  });
});
