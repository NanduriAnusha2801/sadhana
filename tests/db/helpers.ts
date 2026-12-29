import { randomUUID } from "node:crypto";
import { JOURNEY_DEFAULTS, REMINDER_DEFAULTS } from "@/lib/defaults";
import type { PlanInput } from "@/lib/schemas";
import type { CountOp, ReminderPreferences, Snapshot } from "@/lib/types";
import { db } from "@/server/db";
import { createSloka } from "@/server/slokas";

/** Noon in Kolkata on the given day. */
export const noon = (date: string) => new Date(`${date}T06:30:00Z`);

export const newUser = async () => (await db().user.create({ data: { key: randomUUID() } })).id;

export const plan: PlanInput = { ...JOURNEY_DEFAULTS, startDate: "2026-01-01", allowExtra: false };

export async function addSloka(userId: string, name: string, over: Partial<PlanInput> = {}, reminders: Partial<ReminderPreferences> = {}, now = noon("2026-01-01")) {
  const slokaId = randomUUID();
  const snapshot = await createSloka(
    userId,
    {
      id: slokaId,
      details: { name, text: "", script: "SANSKRIT", description: "", icon: "om" },
      plan: { ...plan, ...over },
      reminders: { ...REMINDER_DEFAULTS, ...reminders },
    },
    now,
  );
  return { userId, slokaId, journeyId: snapshot.slokas.find((s) => s.id === slokaId)!.journey.id };
}

export const newJourney = async (over: Partial<PlanInput> = {}) => addSloka(await newUser(), "Gayatri Mantra", over);

export const add = (journeyId: string, at: Date, amount = 1): CountOp => ({ id: randomUUID(), journeyId, at: at.toISOString(), kind: "ADD", amount });
export const undo = (journeyId: string, at: Date): CountOp => ({ id: randomUUID(), journeyId, at: at.toISOString(), kind: "UNDO" });

export const journeyOf = (s: Snapshot, slokaId?: string) => (slokaId ? s.slokas.find((x) => x.id === slokaId)! : s.slokas[0]).journey;
export const countOn = (s: Snapshot, date: string, slokaId?: string) => journeyOf(s, slokaId).records.find((r) => r.date === date)?.count ?? 0;
