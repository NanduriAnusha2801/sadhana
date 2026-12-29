import { isComplete } from "./counting";
import { addDays, daysBetween, type IsoDate } from "./dates";
import type { JourneyData } from "./types";

export type DayStatus = "completed" | "incomplete" | "missed" | "active" | "upcoming";

export interface JourneyDay {
  day: number;
  date: IsoDate;
  count: number;
  target: number;
  status: DayStatus;
}

export interface JourneyView {
  phase: "upcoming" | "active" | "finished";
  /** 1-based, clamped to the journey. 0 before it starts. */
  dayNumber: number;
  endDate: IsoDate;
  days: JourneyDay[];
  /** Null when today is outside the journey. */
  today: JourneyDay | null;
  completedDays: number;
  incompleteDays: number;
  missedDays: number;
  currentStreak: number;
  longestStreak: number;
  totalRepetitions: number;
  /** 0–1. Share of the whole journey's repetitions; extras don't count. */
  progress: number;
}

export function buildJourneyView(journey: JourneyData, today: IsoDate): JourneyView {
  const asOf = journey.archivedOn ?? today;
  const closed = journey.archivedOn !== null;
  const records = new Map(journey.records.map((r) => [r.date, r]));
  const endDate = addDays(journey.startDate, journey.totalDays - 1);

  const days = Array.from({ length: journey.totalDays }, (_, i): JourneyDay => {
    const date = addDays(journey.startDate, i);
    const record = records.get(date);
    const count = record?.count ?? 0;
    // Today and future days follow the current target; past days keep theirs.
    const target = record?.target ?? journey.dailyTarget;
    let status: DayStatus;
    if (count > 0 && isComplete({ count, target })) status = "completed";
    else if (date > asOf) status = "upcoming";
    else if (date === asOf && !closed) status = "active";
    else status = count > 0 ? "incomplete" : "missed";
    return { day: i + 1, date, count, target, status };
  });

  let longestStreak = 0;
  let run = 0;
  let currentStreak = 0;
  for (const d of days) {
    if (d.date > asOf) break;
    run = d.status === "completed" ? run + 1 : 0;
    longestStreak = Math.max(longestStreak, run);
    // An unfinished today doesn't break the streak until the day is over.
    if (d.status !== "active") currentStreak = run;
  }

  const count = (s: DayStatus) => days.filter((d) => d.status === s).length;
  const goal = days.reduce((sum, d) => sum + d.target, 0);
  const done = days.reduce((sum, d) => sum + Math.min(d.count, d.target), 0);
  const todayDay = closed ? null : (days.find((d) => d.date === today) ?? null);
  const elapsed = daysBetween(journey.startDate, asOf) + 1;

  let phase: JourneyView["phase"] = "active";
  if (elapsed < 1) phase = "upcoming";
  else if (closed || asOf > endDate || (asOf === endDate && todayDay?.status === "completed"))
    phase = "finished";

  return {
    phase,
    dayNumber: Math.min(Math.max(elapsed, 0), journey.totalDays),
    endDate,
    days,
    today: todayDay,
    completedDays: count("completed"),
    incompleteDays: count("incomplete"),
    missedDays: count("missed"),
    currentStreak,
    longestStreak,
    totalRepetitions: days.reduce((sum, d) => sum + d.count, 0),
    progress: goal ? done / goal : 0,
  };
}

/** Whole percent that never rounds up to 100 before the work is done. */
export const percent = (fraction: number) => (fraction >= 1 ? 100 : Math.floor(fraction * 100));
