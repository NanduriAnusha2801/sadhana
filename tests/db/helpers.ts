import { randomUUID } from "node:crypto";
import type { z } from "zod";
import { JOURNEY_DEFAULTS } from "@/lib/defaults";
import type { startJourneyInput } from "@/lib/schemas";
import type { CountOp, Snapshot } from "@/lib/types";
import { db } from "@/server/db";
import { startJourney } from "@/server/journeys";

/** Noon in Kolkata on the given day. */
export const noon = (date: string) => new Date(`${date}T06:30:00Z`);

export async function newUser() {
  const user = await db().user.create({ data: { key: randomUUID(), reminder: { create: {} } } });
  return user.id;
}

export const journeyFields: z.output<typeof startJourneyInput> = {
  slokaName: "Gayatri Mantra",
  slokaText: "",
  slokaScript: "SANSKRIT",
  ...JOURNEY_DEFAULTS,
  startDate: "2026-01-01",
  allowExtra: false,
  previous: "archive",
};

export async function newJourney(overrides: Partial<typeof journeyFields> = {}, now = noon("2026-01-01")) {
  const userId = await newUser();
  const snapshot = await startJourney(userId, { ...journeyFields, ...overrides }, now);
  return { userId, journeyId: snapshot.journey!.id };
}

export const add = (journeyId: string, at: Date, amount = 1): CountOp => ({
  id: randomUUID(),
  journeyId,
  at: at.toISOString(),
  kind: "ADD",
  amount,
});
export const undo = (journeyId: string, at: Date): CountOp => ({ id: randomUUID(), journeyId, at: at.toISOString(), kind: "UNDO" });

export const countOn = (s: Snapshot, date: string) => s.journey?.records.find((r) => r.date === date)?.count ?? 0;
