import { localTime, toDbDate, type IsoDate } from "@/lib/dates";
import { acceptsDate } from "@/lib/journey";
import { applyStep, isComplete, type CountState } from "@/lib/counting";
import type { CountOp, SyncResult } from "@/lib/types";
import type { CountKind } from "@/generated/prisma/client";
import type { Tx } from "./db";
import { getSnapshot, journeyParts, toJourneyData } from "./snapshot";
import { withUserLock } from "./user";

interface OpenDay {
  practiceId: string;
  target: number;
  completedAt: Date | null;
  state: CountState;
  /** Ids behind state.undoStack, same order. */
  undoIds: string[];
  undone: string[];
  created: { id: string; practiceId: string; kind: CountKind; applied: number; undoneAt: Date | null; tappedAt: Date }[];
}

async function openDay(tx: Tx, journeyId: string, dailyTarget: number, date: IsoDate, undoDepth: number): Promise<OpenDay> {
  const practice = await tx.dailyPractice.upsert({
    where: { journeyId_date: { journeyId, date: toDbDate(date) } },
    create: { journeyId, date: toDbDate(date), target: dailyTarget },
    update: {},
  });
  const undoable = undoDepth
    ? await tx.countEvent.findMany({
        where: { practiceId: practice.id, kind: "ADD", undoneAt: null, applied: { gt: 0 } },
        orderBy: { seq: "desc" },
        take: undoDepth,
      })
    : [];
  undoable.reverse();
  return {
    practiceId: practice.id,
    target: practice.target,
    completedAt: practice.completedAt,
    state: { count: practice.count, undoStack: undoable.map((e) => e.applied) },
    undoIds: undoable.map((e) => e.id),
    undone: [],
    created: [],
  };
}

/**
 * Applies a batch of taps in order. Safe to repeat: an id that was already
 * stored is reported as a duplicate and changes nothing.
 */
export function syncOps(userId: string, ops: CountOp[], now = new Date()): Promise<SyncResult> {
  return withUserLock(userId, async (tx, user) => {
    const results: SyncResult["results"] = [];
    const today = localTime(user.timezone, now).date;
    // Only journeys in progress, and only this user's: a tap for anything
    // archived, deleted or unknown finds nothing here and is rejected.
    const found = await tx.journey.findMany({
      where: { id: { in: [...new Set(ops.map((o) => o.journeyId))] }, status: "ACTIVE", sloka: { userId, status: "ACTIVE" } },
      include: journeyParts,
    });
    const journeys = new Map(found.map((j) => [j.id, { slokaId: j.slokaId, ...toJourneyData(j) }]));
    const seen = new Set(
      (await tx.countEvent.findMany({ where: { id: { in: ops.map((o) => o.id) } }, select: { id: true } })).map((e) => e.id),
    );
    const undoDepth = ops.filter((o) => o.kind === "UNDO").length;
    const days = new Map<string, OpenDay>();

    for (const op of ops) {
      if (seen.has(op.id)) {
        results.push({ id: op.id, outcome: "duplicate", applied: 0 });
        continue;
      }
      // The day comes from when the tap happened, not when it arrived, so
      // offline taps from before midnight stay on their own day. A fast
      // device clock can't push a tap into the future.
      const tappedAt = new Date(Math.min(Date.parse(op.at), now.getTime()));
      const date = localTime(user.timezone, tappedAt).date;
      const journey = journeys.get(op.journeyId);
      // Taps from a paused day are accepted: another device may have paused
      // while this one was offline, and real repetitions are never dropped.
      if (!journey || (op.slokaId && op.slokaId !== journey.slokaId) || !acceptsDate(journey, date, today)) {
        results.push({ id: op.id, outcome: "rejected", applied: 0 });
        continue;
      }
      seen.add(op.id);

      const key = `${journey.id}/${date}`;
      let day = days.get(key);
      if (!day) days.set(key, (day = await openDay(tx, journey.id, journey.dailyTarget, date, undoDepth)));

      const { state, applied, outcome } = applyStep(day.state, op, { target: day.target, allowExtra: journey.allowExtra });
      day.state = state;
      day.created.push({ id: op.id, practiceId: day.practiceId, kind: op.kind, applied, undoneAt: null, tappedAt });
      if (applied > 0) day.undoIds.push(op.id);
      if (applied < 0) {
        const target = day.undoIds.pop()!;
        const fresh = day.created.find((e) => e.id === target);
        if (fresh) fresh.undoneAt = now;
        else day.undone.push(target);
      }
      if (!isComplete({ count: state.count, target: day.target })) day.completedAt = null;
      else day.completedAt ??= tappedAt;
      results.push({ id: op.id, outcome, applied });
    }

    for (const day of days.values()) {
      await tx.countEvent.createMany({ data: day.created });
      if (day.undone.length)
        await tx.countEvent.updateMany({ where: { id: { in: day.undone } }, data: { undoneAt: now } });
      await tx.dailyPractice.update({
        where: { id: day.practiceId },
        data: { count: day.state.count, completedAt: day.completedAt },
      });
    }
    return { results, snapshot: await getSnapshot(userId, now, tx) };
  });
}
