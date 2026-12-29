import { isComplete } from "./counting";
import { addDays, type IsoDate } from "./dates";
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
  /** Its calendar is on hold. */
  paused: boolean;
  endDate: IsoDate;
  days: JourneyDay[];
  /** Null when today is outside the journey, or paused with nothing chanted. */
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

type Calendar = Pick<JourneyData, "startDate" | "totalDays" | "pauses" | "records">;

/**
 * The journey's days in order. A paused day is passed over, moving the end
 * date out, unless something was chanted on it.
 */
export function journeyDates(journey: Calendar, asOf: IsoDate, alsoPractised?: IsoDate): IsoDate[] {
  const practised = new Set(journey.records.filter((r) => r.count > 0).map((r) => r.date));
  if (alsoPractised) practised.add(alsoPractised);
  const paused = (d: IsoDate) => journey.pauses.some((p) => d >= p.from && (p.to ? d < p.to : d <= asOf));
  const dates: IsoDate[] = [];
  for (let d = journey.startDate; dates.length < journey.totalDays; d = addDays(d, 1))
    if (practised.has(d) || !paused(d)) dates.push(d);
  return dates;
}

/** Whether a repetition made on this date belongs to the journey. */
export const acceptsDate = (journey: Calendar, date: IsoDate, asOf: IsoDate) =>
  date >= journey.startDate && journeyDates(journey, asOf, date).includes(date);

export const isPaused = (journey: Pick<JourneyData, "pauses">) => journey.pauses.some((p) => p.to === null);

export function buildJourneyView(journey: JourneyData, today: IsoDate): JourneyView {
  const asOf = journey.archivedOn ?? today;
  const closed = journey.archivedOn !== null;
  const records = new Map(journey.records.map((r) => [r.date, r]));
  const dates = journeyDates(journey, asOf);
  const endDate = dates[dates.length - 1];

  const days = dates.map((date, i): JourneyDay => {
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

  let phase: JourneyView["phase"] = "active";
  if (asOf < journey.startDate) phase = "upcoming";
  else if (closed || asOf > endDate || (asOf === endDate && todayDay?.status === "completed"))
    phase = "finished";

  return {
    phase,
    dayNumber: dates.filter((d) => d <= asOf).length,
    paused: !closed && isPaused(journey),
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
