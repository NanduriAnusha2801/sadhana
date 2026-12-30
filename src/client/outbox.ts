import { applyStep, type CountState } from "@/lib/counting";
import { localTime } from "@/lib/dates";
import type { CountOp, SlokaData } from "@/lib/types";

const PREFIX = "sadhana:op:";

/**
 * Taps not yet confirmed by the server. Each lives under its own
 * localStorage key: writes finish before the tap handler returns, so closing
 * the app loses nothing, and two tabs can't overwrite each other's taps.
 */
export class Outbox {
  private last = 0;

  constructor(private readonly store: Pick<Storage, "getItem" | "setItem" | "removeItem" | "key" | "length">) {}

  add(op: CountOp) {
    // Keys sort in tap order, even for taps within one millisecond.
    this.last = Math.max(this.last + 1, Date.now() * 100);
    this.store.setItem(`${PREFIX}${String(this.last).padStart(17, "0")}:${op.id}`, JSON.stringify(op));
  }

  list(): CountOp[] {
    const keys: string[] = [];
    for (let i = 0; i < this.store.length; i++) {
      const key = this.store.key(i);
      if (key?.startsWith(PREFIX)) keys.push(key);
    }
    return keys.sort().flatMap((key) => {
      try {
        return [JSON.parse(this.store.getItem(key)!) as CountOp];
      } catch {
        return [];
      }
    });
  }

  remove(ids: Iterable<string>) {
    const gone = new Set(ids);
    const keys: string[] = [];
    for (let i = 0; i < this.store.length; i++) keys.push(this.store.key(i)!);
    for (const key of keys) if (key.startsWith(PREFIX) && gone.has(key.split(":").at(-1)!)) this.store.removeItem(key);
  }

  /** Forgets taps waiting for a deleted sloka, and only those. */
  removeSloka(slokaId: string, journeyId?: string) {
    this.remove(
      this.list()
        .filter((op) => op.slokaId === slokaId || (journeyId !== undefined && op.journeyId === journeyId))
        .map((op) => op.id),
    );
  }
}

export type PendingSloka = SlokaData & { canUndo: boolean };

/**
 * One sloka as the server last described it, with its own waiting taps on
 * top. Taps the server already included (sent, but the reply was lost) are
 * not counted twice, and taps for other journeys are ignored.
 */
export function withPending(sloka: SlokaData, pending: CountOp[], timezone: string, snapshotDay: string, today: string): PendingSloka {
  const { journey } = sloka;
  const known = new Set(sloka.recentEvents.map((e) => e.id));
  const states = new Map<string, CountState & { target: number }>();
  const open = (date: string) => {
    let s = states.get(date);
    if (!s) {
      const record = journey.records.find((r) => r.date === date);
      s = {
        count: record?.count ?? 0,
        target: record?.target ?? journey.dailyTarget,
        undoStack: date === snapshotDay ? sloka.recentEvents.filter((e) => e.undoable).map((e) => e.applied) : [],
      };
      states.set(date, s);
    }
    return s;
  };

  for (const op of pending) {
    if (op.journeyId !== journey.id || known.has(op.id)) continue;
    const date = localTime(timezone, new Date(op.at)).date;
    const day = open(date);
    states.set(date, { ...applyStep(day, op, { target: day.target, allowExtra: journey.allowExtra }).state, target: day.target });
  }
  const canUndo = open(today).undoStack.length > 0;
  const records = journey.records.filter((r) => !states.has(r.date));
  for (const [date, s] of states) if (s.count > 0 || journey.records.some((r) => r.date === date)) records.push({ date, count: s.count, target: s.target });
  return { ...sloka, journey: { ...journey, records }, canUndo };
}
