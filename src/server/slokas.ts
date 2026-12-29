import type { z } from "zod";
import { isComplete } from "@/lib/counting";
import { addDays, formatDate, fromDbDate, localTime, toDbDate, type IsoDate } from "@/lib/dates";
import { isPaused, journeyDates } from "@/lib/journey";
import type { createSlokaInput, PlanInput, slokaAction, updateSlokaInput } from "@/lib/schemas";
import type { SlokaHistory } from "@/lib/types";
import { db, type Tx } from "./db";
import { AppError } from "./errors";
import { getSnapshot, journeyParts, toJourneyData } from "./snapshot";
import { withUserLock } from "./user";

const planData = ({ startDate, ...rest }: PlanInput) => ({ ...rest, startDate: toDbDate(startDate) });

/** The sloka, only if it belongs to this user. */
async function owned(tx: Tx, userId: string, id: string) {
  const sloka = await tx.sloka.findFirst({
    where: { id, userId },
    include: { journeys: { where: { status: "ACTIVE" }, include: journeyParts } },
  });
  if (!sloka) throw new AppError("That sloka no longer exists.", 404);
  return { sloka, journey: sloka.journeys[0] ?? null };
}

export function createSloka(userId: string, input: z.output<typeof createSlokaInput>, now = new Date()) {
  return withUserLock(userId, async (tx) => {
    const { count } = await tx.sloka.createMany({ data: [{ id: input.id, userId, ...input.details }], skipDuplicates: true });
    if (count) {
      await tx.journey.create({ data: { slokaId: input.id, ...planData(input.plan) } });
      await tx.slokaReminder.create({ data: { slokaId: input.id, ...input.reminders } });
    }
    return getSnapshot(userId, now, tx);
  });
}

export function updateSloka(userId: string, id: string, input: z.output<typeof updateSlokaInput>, now = new Date()) {
  return withUserLock(userId, async (tx, user) => {
    const { journey } = await owned(tx, userId, id);
    if (input.details) await tx.sloka.update({ where: { id }, data: input.details });
    if (input.reminders)
      await tx.slokaReminder.upsert({ where: { slokaId: id }, create: { slokaId: id, ...input.reminders }, update: input.reminders });
    if (input.plan) {
      if (!journey) throw new AppError("This sloka has no journey in progress. Restart it to set a new one.", 409);
      await changePlan(tx, journey, input.plan, localTime(user.timezone, now).date, now);
    }
    return getSnapshot(userId, now, tx);
  });
}

type ActiveJourney = NonNullable<Awaited<ReturnType<typeof owned>>["journey"]>;

/** Edits a journey in progress. Never drops recorded days. */
async function changePlan(tx: Tx, journey: ActiveJourney, plan: PlanInput, today: IsoDate, now: Date) {
  const dates = new Set(journeyDates({ ...toJourneyData(journey), ...plan }, today));
  const outside = journey.days.find((d) => d.count > 0 && !dates.has(fromDbDate(d.date)));
  if (outside)
    throw new AppError(
      `These dates would leave out ${formatDate(fromDbDate(outside.date))}, when you chanted ${outside.count.toLocaleString("en-IN")} times. Choose dates that include it, or restart the journey instead.`,
      409,
    );
  await tx.journey.update({ where: { id: journey.id }, data: planData(plan) });

  // A new target applies from today on; earlier days keep the one they had.
  const row = journey.days.find((d) => fromDbDate(d.date) === today);
  if (row && plan.dailyTarget !== journey.dailyTarget)
    await tx.dailyPractice.update({
      where: { id: row.id },
      data: {
        target: plan.dailyTarget,
        completedAt: isComplete({ count: row.count, target: plan.dailyTarget }) ? (row.completedAt ?? now) : null,
      },
    });
}

async function closeJourney(tx: Tx, journey: ActiveJourney, today: IsoDate) {
  await tx.journeyPause.updateMany({ where: { journeyId: journey.id, endedOn: null }, data: { endedOn: toDbDate(addDays(today, 1)) } });
  await tx.journey.update({ where: { id: journey.id }, data: { status: "ARCHIVED", archivedOn: toDbDate(today) } });
}

export function actOnSloka(userId: string, id: string, input: z.output<typeof slokaAction>, now = new Date()) {
  return withUserLock(userId, async (tx, user) => {
    const today = localTime(user.timezone, now).date;
    const { journey } = await owned(tx, userId, id);

    if (input.action === "restart") {
      if (journey && input.previous === "delete") await tx.journey.delete({ where: { id: journey.id } });
      else if (journey) await closeJourney(tx, journey, today);
      await tx.journey.create({ data: { slokaId: id, ...planData(input.plan) } });
      await tx.sloka.update({ where: { id }, data: { status: "ACTIVE" } });
      return getSnapshot(userId, now, tx);
    }

    if (!journey) throw new AppError("This sloka is archived. Restart it to continue.", 409);
    const data = toJourneyData(journey);
    switch (input.action) {
      case "pause":
        if (!isPaused(data)) await tx.journeyPause.create({ data: { journeyId: journey.id, startedOn: toDbDate(today) } });
        break;
      case "resume":
        // Resumed on the day it was paused: nothing was passed over.
        await tx.journeyPause.deleteMany({ where: { journeyId: journey.id, endedOn: null, startedOn: { gte: toDbDate(today) } } });
        await tx.journeyPause.updateMany({ where: { journeyId: journey.id, endedOn: null }, data: { endedOn: toDbDate(today) } });
        break;
      case "reset-today": {
        // Events stay, marked undone, so late retries are still recognised.
        const row = journey.days.find((d) => fromDbDate(d.date) === today);
        if (!row) break;
        await tx.countEvent.updateMany({ where: { practiceId: row.id, undoneAt: null }, data: { undoneAt: now } });
        await tx.dailyPractice.update({ where: { id: row.id }, data: { count: 0, completedAt: null } });
        break;
      }
      case "extend": {
        const totalDays = journey.totalDays + input.days;
        if (totalDays > 366) throw new AppError(`A journey can be at most 366 days. This one is ${journey.totalDays}.`, 422);
        // Extending after the end carries on from today; the days in between
        // are passed over rather than counted as missed.
        const next = addDays(journeyDates(data, today).at(-1)!, 1);
        if (next < today && !isPaused(data))
          await tx.journeyPause.create({ data: { journeyId: journey.id, startedOn: toDbDate(next), endedOn: toDbDate(today) } });
        await tx.journey.update({ where: { id: journey.id }, data: { totalDays } });
        break;
      }
      case "archive":
        await closeJourney(tx, journey, today);
        await tx.sloka.update({ where: { id }, data: { status: "ARCHIVED" } });
    }
    return getSnapshot(userId, now, tx);
  });
}

/** Removes a sloka and everything recorded under it, and nothing else. */
export function deleteSloka(userId: string, id: string, now = new Date()) {
  return withUserLock(userId, async (tx) => {
    await owned(tx, userId, id);
    await tx.sloka.delete({ where: { id } });
    return getSnapshot(userId, now, tx);
  });
}

const history = {
  include: { journeys: { where: { status: "ARCHIVED" }, include: journeyParts, orderBy: { createdAt: "desc" } } },
} as const;

/** Finished and restarted journeys, per sloka, archived slokas included. */
export async function listHistory(userId: string, id?: string): Promise<SlokaHistory[]> {
  const slokas = await db().sloka.findMany({ where: { userId, id }, orderBy: { createdAt: "asc" }, ...history });
  return slokas.map((s) => ({
    id: s.id,
    name: s.name,
    text: s.text,
    script: s.script,
    description: s.description,
    icon: s.icon,
    archived: s.status === "ARCHIVED",
    earlier: s.journeys.map(toJourneyData),
  }));
}

export async function deleteArchivedJourney(userId: string, journeyId: string) {
  const { count } = await db().journey.deleteMany({ where: { id: journeyId, status: "ARCHIVED", sloka: { userId } } });
  if (!count) throw new AppError("That earlier journey no longer exists.", 404);
}
