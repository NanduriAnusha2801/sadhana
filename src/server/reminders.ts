import { isComplete } from "@/lib/counting";
import { localTime, toDbDate, type IsoDate } from "@/lib/dates";
import { acceptsDate, isPaused } from "@/lib/journey";
import { REMINDER_MESSAGES, reminderEligibility } from "@/lib/reminders";
import { Prisma } from "@/generated/prisma/client";
import { db } from "./db";
import { pushToUser, type SendPush } from "./push";
import { journeyParts, toJourneyData, toReminders } from "./snapshot";

const MAX_ATTEMPTS = 3;
const STALE_CLAIM_MS = 5 * 60_000;

/**
 * Reserves a slot. Returns false if another run already sent or is sending
 * it, or the sloka was deleted since this run began. Failed and abandoned attempts can be claimed again.
 */
async function claimSlot(slokaId: string, date: IsoDate, slot: number, now: Date): Promise<boolean> {
  const key = { slokaId, date: toDbDate(date), slot };
  const created = await db()
    .reminderDelivery.createMany({ data: [{ ...key, claimedAt: now }], skipDuplicates: true })
    .catch((error) => {
      // Without its sloka there is nothing to remind; carry on with the others.
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2003") return { count: 0 };
      throw error;
    });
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

/** Sends whatever is due right now, sloka by sloka. Safe to call as often as you like. */
export async function runReminders({
  now = new Date(),
  userId,
  send,
}: { now?: Date; userId?: string; send?: SendPush } = {}) {
  const slokas = await db().sloka.findMany({
    where: { status: "ACTIVE", reminder: { enabled: true }, user: { id: userId, subscriptions: { some: {} } } },
    include: { user: true, reminder: true, journeys: { where: { status: "ACTIVE" }, include: journeyParts } },
    orderBy: { createdAt: "asc" },
  });
  const outcomes: Record<string, number> = {};
  const tally = (key: string) => (outcomes[key] = (outcomes[key] ?? 0) + 1);

  for (const sloka of slokas) {
    const { date, minute } = localTime(sloka.user.timezone, now);
    const journey = sloka.journeys[0] && toJourneyData(sloka.journeys[0]);
    const day = journey?.records.find((r) => r.date === date);
    const settings = toReminders(sloka.reminder);
    const verdict = reminderEligibility({
      settings,
      inJourney: Boolean(journey && !isPaused(journey) && acceptsDate(journey, date, date)),
      completedToday: Boolean(day && isComplete(day)),
      minute,
    });
    if (!verdict.send) {
      tally(verdict.reason);
      continue;
    }
    if (!(await claimSlot(sloka.id, date, verdict.slot, now))) {
      tally("already-sent");
      continue;
    }
    const report = await pushToUser(
      sloka.userId,
      {
        title: sloka.name,
        body: settings.message || REMINDER_MESSAGES[Math.floor(verdict.slot / 60) % REMINDER_MESSAGES.length],
        url: `/practice/${sloka.id}`,
        // Its own tag, so two slokas due together show as two notifications.
        tag: `sadhana-${sloka.id}`,
        sound: settings.soundEnabled,
        vibrate: settings.vibrationEnabled,
      },
      send,
    );
    const ok = report.delivered > 0;
    // updateMany: the sloka may have been deleted while this was sending.
    await db().reminderDelivery.updateMany({
      where: { slokaId: sloka.id, date: toDbDate(date), slot: verdict.slot },
      data: { status: ok ? "SENT" : "FAILED" },
    });
    tally(ok ? "sent" : "failed");
  }
  return { checked: slokas.length, outcomes };
}
