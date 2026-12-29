import type { DailyPractice, Journey } from "@/generated/prisma/client";
import { fromDbDate, localTime, toDbDate } from "@/lib/dates";
import { REMINDER_DEFAULTS } from "@/lib/defaults";
import type { JourneyData, Snapshot } from "@/lib/types";
import { db, type Tx } from "./db";

const RECENT_EVENTS = 40;

export function toJourneyData(journey: Journey & { days: DailyPractice[] }): JourneyData {
  return {
    id: journey.id,
    slokaName: journey.slokaName,
    slokaText: journey.slokaText,
    slokaScript: journey.slokaScript,
    totalDays: journey.totalDays,
    dailyTarget: journey.dailyTarget,
    allowExtra: journey.allowExtra,
    startDate: fromDbDate(journey.startDate),
    archivedOn: journey.archivedOn && fromDbDate(journey.archivedOn),
    records: journey.days.map((d) => ({ date: fromDbDate(d.date), count: d.count, target: d.target })),
  };
}

export async function getSnapshot(userId: string, now = new Date(), tx: Tx = db()): Promise<Snapshot> {
  const user = await tx.user.findUniqueOrThrow({
    where: { id: userId },
    include: {
      reminder: true,
      journeys: { where: { status: "ACTIVE" }, include: { days: { orderBy: { date: "asc" } } } },
    },
  });
  const today = localTime(user.timezone, now).date;
  const journey = user.journeys[0];
  const practice = journey?.days.find((d) => d.date.getTime() === toDbDate(today).getTime());
  const events = practice
    ? await tx.countEvent.findMany({
        where: { practiceId: practice.id },
        orderBy: { seq: "desc" },
        take: RECENT_EVENTS,
      })
    : [];
  const r = user.reminder ?? REMINDER_DEFAULTS;

  return {
    serverNow: now.toISOString(),
    today,
    preferences: {
      timezone: user.timezone,
      theme: user.theme,
      soundEnabled: user.soundEnabled,
      vibrationEnabled: user.vibrationEnabled,
      quickAddEnabled: user.quickAddEnabled,
      quickAddAmounts: user.quickAddAmounts,
    },
    reminders: {
      enabled: r.enabled,
      mode: r.mode,
      intervalMinutes: r.intervalMinutes,
      startMinute: r.startMinute,
      endMinute: r.endMinute,
      customTimes: r.customTimes,
      soundEnabled: r.soundEnabled,
      vibrationEnabled: r.vibrationEnabled,
    },
    journey: journey ? toJourneyData(journey) : null,
    recentEvents: events.reverse().map((e) => ({
      id: e.id,
      applied: e.applied,
      undoable: e.kind === "ADD" && e.applied > 0 && e.undoneAt === null,
    })),
    vapidPublicKey: process.env.VAPID_PUBLIC_KEY || null,
  };
}
