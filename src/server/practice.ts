import { addDays, fromDbDate, localTime, toDbDate, type IsoDate } from "@/lib/dates";
import { applyStep, isComplete, type CountState } from "@/lib/counting";
import type { CountOp, SyncResult } from "@/lib/types";
import type { CountKind } from "@/generated/prisma/client";
import type { Tx } from "./db";
import { AppError } from "./errors";
import { getSnapshot } from "./snapshot";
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
    const journey = await tx.journey.findFirst({ where: { userId, status: "ACTIVE" } });
    const seen = new Set(
      (await tx.countEvent.findMany({ where: { id: { in: ops.map((o) => o.id) } }, select: { id: true } })).map((e) => e.id),
    );
    const undoDepth = ops.filter((o) => o.kind === "UNDO").length;
    const days = new Map<IsoDate, OpenDay>();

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
      const start = journey && fromDbDate(journey.startDate);
      if (!journey || !start || op.journeyId !== journey.id || date < start || date > addDays(start, journey.totalDays - 1)) {
        results.push({ id: op.id, outcome: "rejected", applied: 0 });
        continue;
      }
      seen.add(op.id);

      let day = days.get(date);
      if (!day) days.set(date, (day = await openDay(tx, journey.id, journey.dailyTarget, date, undoDepth)));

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

/** Zeroes today only. Events stay (marked undone) so late retries still dedupe. */
export function resetToday(userId: string, now = new Date()) {
  return withUserLock(userId, async (tx, user) => {
    const journey = await tx.journey.findFirst({ where: { userId, status: "ACTIVE" } });
    if (!journey) throw new AppError("There is no active journey to reset.", 404);
    const practice = await tx.dailyPractice.findUnique({
      where: { journeyId_date: { journeyId: journey.id, date: toDbDate(localTime(user.timezone, now).date) } },
    });
    if (practice) {
      await tx.countEvent.updateMany({ where: { practiceId: practice.id, undoneAt: null }, data: { undoneAt: now } });
      await tx.dailyPractice.update({ where: { id: practice.id }, data: { count: 0, completedAt: null } });
    }
    return getSnapshot(userId, now, tx);
  });
}
