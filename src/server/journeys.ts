import type { z } from "zod";
import { isComplete } from "@/lib/counting";
import { addDays, formatDate, fromDbDate, localTime, toDbDate } from "@/lib/dates";
import type { journeyPatch, startJourneyInput } from "@/lib/schemas";
import { db } from "./db";
import { AppError } from "./errors";
import { getSnapshot, toJourneyData } from "./snapshot";
import { withUserLock } from "./user";

/** Starts a journey, archiving (or deleting, if asked) the current one. */
export function startJourney(userId: string, input: z.output<typeof startJourneyInput>, now = new Date()) {
  return withUserLock(userId, async (tx, user) => {
    const { previous, startDate, ...fields } = input;
    const today = localTime(user.timezone, now).date;
    const active = await tx.journey.findFirst({ where: { userId, status: "ACTIVE" } });
    if (active && previous === "delete") await tx.journey.delete({ where: { id: active.id } });
    else if (active)
      await tx.journey.update({ where: { id: active.id }, data: { status: "ARCHIVED", archivedOn: toDbDate(today) } });
    await tx.journey.create({ data: { ...fields, userId, startDate: toDbDate(startDate) } });
    return getSnapshot(userId, now, tx);
  });
}

/** Edits the active journey. Never drops recorded days. */
export function updateJourney(userId: string, patch: z.output<typeof journeyPatch>, now = new Date()) {
  return withUserLock(userId, async (tx, user) => {
    const journey = await tx.journey.findFirst({ where: { userId, status: "ACTIVE" } });
    if (!journey) throw new AppError("There is no active journey to edit.", 404);

    const startDate = patch.startDate ?? fromDbDate(journey.startDate);
    const totalDays = patch.totalDays ?? journey.totalDays;
    const endDate = addDays(startDate, totalDays - 1);
    const outside = await tx.dailyPractice.findFirst({
      where: {
        journeyId: journey.id,
        count: { gt: 0 },
        OR: [{ date: { lt: toDbDate(startDate) } }, { date: { gt: toDbDate(endDate) } }],
      },
      orderBy: { date: "asc" },
    });
    if (outside)
      throw new AppError(
        `These dates would leave out ${formatDate(fromDbDate(outside.date))}, when you chanted ${outside.count.toLocaleString("en-IN")} times. Choose dates that include it, or reset the journey instead.`,
        409,
      );

    await tx.journey.update({
      where: { id: journey.id },
      data: { ...patch, startDate: toDbDate(startDate) },
    });

    // A new target applies from today on; earlier days keep the one they had.
    if (patch.dailyTarget !== undefined && patch.dailyTarget !== journey.dailyTarget) {
      const today = await tx.dailyPractice.findUnique({
        where: { journeyId_date: { journeyId: journey.id, date: toDbDate(localTime(user.timezone, now).date) } },
      });
      if (today)
        await tx.dailyPractice.update({
          where: { id: today.id },
          data: {
            target: patch.dailyTarget,
            completedAt: isComplete({ count: today.count, target: patch.dailyTarget }) ? (today.completedAt ?? now) : null,
          },
        });
    }
    return getSnapshot(userId, now, tx);
  });
}

export async function listArchivedJourneys(userId: string) {
  const journeys = await db().journey.findMany({
    where: { userId, status: "ARCHIVED" },
    include: { days: { orderBy: { date: "asc" } } },
    orderBy: { createdAt: "desc" },
  });
  return journeys.map(toJourneyData);
}

export async function deleteArchivedJourney(userId: string, id: string) {
  const { count } = await db().journey.deleteMany({ where: { id, userId, status: "ARCHIVED" } });
  if (!count) throw new AppError("That archived journey no longer exists.", 404);
}
