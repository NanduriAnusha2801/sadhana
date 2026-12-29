import { describe, expect, it } from "vitest";
import { buildJourneyView } from "@/lib/journey";
import { db } from "@/server/db";
import { deleteArchivedJourney, listArchivedJourneys, startJourney, updateJourney } from "@/server/journeys";
import { syncOps } from "@/server/practice";
import { add, countOn, journeyFields, newJourney, noon } from "./helpers";

const now = noon("2026-01-01");
const later = noon("2026-01-03");

describe("journey reset", () => {
  it("archives the old journey with its counts and starts fresh", async () => {
    const { userId, journeyId } = await newJourney();
    await syncOps(userId, [add(journeyId, now, 500)], now);
    const fresh = await startJourney(userId, { ...journeyFields, totalDays: 21, dailyTarget: 108, startDate: "2026-01-03" }, later);
    expect(fresh.journey).toMatchObject({ totalDays: 21, dailyTarget: 108, records: [] });
    const [old] = await listArchivedJourneys(userId);
    expect(old).toMatchObject({ id: journeyId, archivedOn: "2026-01-03", records: [{ count: 500 }] });
    expect(buildJourneyView(old, "2026-06-01")).toMatchObject({ totalRepetitions: 500, incompleteDays: 1, missedDays: 2 });
  });

  it("deletes the old journey only when asked to", async () => {
    const { userId, journeyId } = await newJourney();
    await startJourney(userId, { ...journeyFields, previous: "delete" }, later);
    expect(await listArchivedJourneys(userId)).toEqual([]);
    expect(await db().journey.findUnique({ where: { id: journeyId } })).toBeNull();
  });

  it("keeps a single active journey under concurrent starts", async () => {
    const { userId } = await newJourney();
    await Promise.all(Array.from({ length: 5 }, () => startJourney(userId, journeyFields, now)));
    expect(await db().journey.count({ where: { userId, status: "ACTIVE" } })).toBe(1);
    expect(await db().journey.count({ where: { userId } })).toBe(6);
  });

  it("ignores taps left over from the previous journey", async () => {
    const { userId, journeyId } = await newJourney();
    await startJourney(userId, journeyFields, now);
    const { results, snapshot } = await syncOps(userId, [add(journeyId, now)], now);
    expect(results[0].outcome).toBe("rejected");
    expect(countOn(snapshot, "2026-01-01")).toBe(0);
  });

  it("can delete an archived journey but never the active one", async () => {
    const { userId, journeyId } = await newJourney();
    await expect(deleteArchivedJourney(userId, journeyId)).rejects.toThrow("no longer exists");
    await startJourney(userId, journeyFields, now);
    await deleteArchivedJourney(userId, journeyId);
    expect(await listArchivedJourneys(userId)).toEqual([]);
  });
});

describe("editing a journey", () => {
  it("changes length without touching history", async () => {
    const { userId, journeyId } = await newJourney();
    await syncOps(userId, [add(journeyId, later, 40)], later);
    const longer = await updateJourney(userId, { totalDays: 60 }, later);
    expect(longer.journey!.totalDays).toBe(60);
    expect(countOn(longer, "2026-01-03")).toBe(40);
  });

  it("refuses dates that would hide a practised day", async () => {
    const { userId, journeyId } = await newJourney();
    await syncOps(userId, [add(journeyId, later, 40)], later);
    await expect(updateJourney(userId, { totalDays: 2 }, later)).rejects.toThrow("leave out");
    await expect(updateJourney(userId, { startDate: "2026-01-04" }, later)).rejects.toThrow("leave out");
  });
});
