import { isComplete } from "@/lib/counting";
import { addDays, fromDbDate, localTime, toDbDate, type IsoDate } from "@/lib/dates";
import { REMINDER_MESSAGES, reminderEligibility } from "@/lib/reminders";
import { db } from "./db";
import { pushToUser, type SendPush } from "./push";

const MAX_ATTEMPTS = 3;
const STALE_CLAIM_MS = 5 * 60_000;

/**
 * Reserves a slot. Returns false if another run already sent or is sending
 * it. Failed and abandoned attempts can be claimed again.
 */
async function claimSlot(userId: string, date: IsoDate, slot: number, now: Date): Promise<boolean> {
  const key = { userId, date: toDbDate(date), slot };
  const created = await db().reminderDelivery.createMany({ data: [{ ...key, claimedAt: now }], skipDuplicates: true });
  if (created.count) return true;
  const retried = await db().reminderDelivery.updateMany({
    where: {
      ...key,
      attempts: { lt: MAX_ATTEMPTS },
      OR: [{ status: "FAILED" }, { status: "SENDING", claimedAt: { lt: new Date(now.getTime() - STALE_CLAIM_MS) } }],
    },
    data: { status: "SENDING", claimedAt: now, attempts: { increment: 1 } },
  });
  return retried.count === 1;
}

/** Sends whatever is due right now. Safe to call as often as you like. */
export async function runReminders({
  now = new Date(),
  userId,
  send,
}: { now?: Date; userId?: string; send?: SendPush } = {}) {
  const users = await db().user.findMany({
    where: { id: userId, reminder: { enabled: true }, subscriptions: { some: {} } },
    include: { reminder: true, journeys: { where: { status: "ACTIVE" } } },
  });
  const outcomes: Record<string, number> = {};
  const tally = (key: string) => (outcomes[key] = (outcomes[key] ?? 0) + 1);

  for (const user of users) {
    const { date, minute } = localTime(user.timezone, now);
    const journey = user.journeys[0];
    const start = journey && fromDbDate(journey.startDate);
    const inJourney = Boolean(start && date >= start && date <= addDays(start, journey.totalDays - 1));
    const practice = inJourney
      ? await db().dailyPractice.findUnique({ where: { journeyId_date: { journeyId: journey.id, date: toDbDate(date) } } })
      : null;
    const verdict = reminderEligibility({
      settings: user.reminder!,
      inJourney,
      completedToday: practice !== null && isComplete(practice),
      minute,
    });
    if (!verdict.send) {
      tally(verdict.reason);
      continue;
    }
    if (!(await claimSlot(user.id, date, verdict.slot, now))) {
      tally("already-sent");
      continue;
    }
    const report = await pushToUser(
      user.id,
      {
        title: journey!.slokaName,
        body: REMINDER_MESSAGES[Math.floor(verdict.slot / 60) % REMINDER_MESSAGES.length],
        url: "/practice",
        tag: "sadhana-reminder",
        sound: user.reminder!.soundEnabled,
        vibrate: user.reminder!.vibrationEnabled,
      },
      send,
    );
    const ok = report.delivered > 0;
    await db().reminderDelivery.update({
      where: { userId_date_slot: { userId: user.id, date: toDbDate(date), slot: verdict.slot } },
      data: { status: ok ? "SENT" : "FAILED" },
    });
    tally(ok ? "sent" : "failed");
  }
  return { checked: users.length, outcomes };
}
