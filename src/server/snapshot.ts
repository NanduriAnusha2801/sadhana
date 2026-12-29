import type { AppSession, DailyPractice, Journey, JourneyPause, SlokaReminder } from "@/generated/prisma/client";
import { fromDbDate, localTime } from "@/lib/dates";
import { REMINDER_DEFAULTS } from "@/lib/defaults";
import type { JourneyData, RecentEvent, ReminderPreferences, Snapshot } from "@/lib/types";
import { securityState } from "./auth";
import { db, type Tx } from "./db";

const RECENT_EVENTS = 40;

export const journeyParts = { days: { orderBy: { date: "asc" } }, pauses: { orderBy: { startedOn: "asc" } } } as const;

export function toJourneyData(journey: Journey & { days: DailyPractice[]; pauses: JourneyPause[] }): JourneyData {
  return {
    id: journey.id,
    totalDays: journey.totalDays,
    dailyTarget: journey.dailyTarget,
    allowExtra: journey.allowExtra,
    startDate: fromDbDate(journey.startDate),
    archivedOn: journey.archivedOn && fromDbDate(journey.archivedOn),
    records: journey.days.map((d) => ({ date: fromDbDate(d.date), count: d.count, target: d.target })),
    pauses: journey.pauses.map((p) => ({ from: fromDbDate(p.startedOn), to: p.endedOn && fromDbDate(p.endedOn) })),
  };
}

export function toReminders(r: SlokaReminder | null): ReminderPreferences {
  if (!r) return { ...REMINDER_DEFAULTS, enabled: false };
  const { enabled, mode, intervalMinutes, startMinute, endMinute, customTimes, soundEnabled, vibrationEnabled, message } = r;
  return { enabled, mode, intervalMinutes, startMinute, endMinute, customTimes, soundEnabled, vibrationEnabled, message };
}

/** Everything the interface needs about slokas in practice. */
export async function getSnapshot(userId: string, now = new Date(), tx: Tx = db(), session?: AppSession | null): Promise<Snapshot> {
  const user = await tx.user.findUniqueOrThrow({
    where: { id: userId },
    include: {
      slokas: {
        where: { status: "ACTIVE" },
        orderBy: { createdAt: "asc" },
        include: { reminder: true, journeys: { where: { status: "ACTIVE" }, include: journeyParts } },
      },
    },
  });
  const today = localTime(user.timezone, now).date;
  const practices = user.slokas.flatMap((s) => s.journeys.flatMap((j) => j.days.filter((d) => fromDbDate(d.date) === today)));
  const events = practices.length
    ? await tx.$queryRaw<(RecentEvent & { practiceId: string })[]>`
        SELECT "id", "practiceId", "applied", ("kind" = 'ADD' AND "applied" > 0 AND "undoneAt" IS NULL) AS "undoable"
        FROM (
          SELECT *, row_number() OVER (PARTITION BY "practiceId" ORDER BY "seq" DESC) AS n
          FROM "CountEvent" WHERE "practiceId" = ANY(${practices.map((p) => p.id)})
        ) latest
        WHERE n <= ${RECENT_EVENTS} ORDER BY "seq"`
    : [];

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
    slokas: user.slokas.flatMap((s) => {
      const journey = s.journeys[0];
      if (!journey) return [];
      const practice = practices.find((p) => p.journeyId === journey.id);
      return [
        {
          id: s.id,
          name: s.name,
          text: s.text,
          script: s.script,
          description: s.description,
          icon: s.icon,
          reminders: toReminders(s.reminder),
          journey: toJourneyData(journey),
          recentEvents: events.filter((e) => e.practiceId === practice?.id).map(({ id, applied, undoable }) => ({ id, applied, undoable })),
        },
      ];
    }),
    security: await securityState(userId, session, tx),
    vapidPublicKey: process.env.VAPID_PUBLIC_KEY || null,
  };
}
