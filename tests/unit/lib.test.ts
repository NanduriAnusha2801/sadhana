import { describe, expect, it } from "vitest";
import { applyStep } from "@/lib/counting";
import { addDays, daysBetween, localTime } from "@/lib/dates";
import { REMINDER_DEFAULTS } from "@/lib/defaults";
import { buildJourneyView, percent } from "@/lib/journey";
import { nextReminder, reminderEligibility, reminderSlots } from "@/lib/reminders";
import { journeyInput, reminderInput } from "@/lib/schemas";
import type { JourneyData } from "@/lib/types";

const h = (hours: number, minutes = 0) => hours * 60 + minutes;

describe("applyStep", () => {
  const rules = { target: 10, allowExtra: false };
  it("counts one, trims at the target and undoes what was applied", () => {
    let s = { count: 0, undoStack: [] as number[] };
    s = applyStep(s, { kind: "ADD", amount: 1 }, rules).state;
    expect(s.count).toBe(1);
    const trimmed = applyStep(s, { kind: "ADD", amount: 27 }, rules);
    expect(trimmed).toMatchObject({ applied: 9, state: { count: 10 } });
    expect(applyStep(trimmed.state, { kind: "ADD", amount: 1 }, rules).outcome).toBe("capped");
    expect(applyStep(trimmed.state, { kind: "UNDO" }, rules).state.count).toBe(1);
  });
  it("adds nothing when the target was lowered below the count", () => {
    expect(applyStep({ count: 50, undoStack: [] }, { kind: "ADD", amount: 1 }, rules).state.count).toBe(50);
  });
});

describe("dates", () => {
  it("rolls over at local midnight", () => {
    expect(localTime("Asia/Kolkata", new Date("2026-01-01T18:29:59Z"))).toEqual({ date: "2026-01-01", minute: 1439 });
    expect(localTime("Asia/Kolkata", new Date("2026-01-01T18:30:00Z"))).toEqual({ date: "2026-01-02", minute: 0 });
  });
  it("counts calendar days across daylight-saving changes", () => {
    // New York skips 02:00–03:00 on 8 March 2026.
    expect(localTime("America/New_York", new Date("2026-03-08T06:59:00Z")).minute).toBe(h(1, 59));
    expect(localTime("America/New_York", new Date("2026-03-08T07:00:00Z"))).toEqual({ date: "2026-03-08", minute: h(3) });
    expect(localTime("America/New_York", new Date("2026-03-09T03:59:59Z")).date).toBe("2026-03-08");
    expect(daysBetween("2026-03-07", "2026-03-09")).toBe(2);
    expect(addDays("2026-02-28", 1)).toBe("2026-03-01");
  });
});

const journey = (counts: (number | null)[], over: Partial<JourneyData> = {}): JourneyData => ({
  id: "j",
  slokaName: "x",
  slokaText: "",
  slokaScript: "SANSKRIT",
  totalDays: 45,
  dailyTarget: 100,
  allowExtra: false,
  startDate: "2026-01-01",
  archivedOn: null,
  records: counts.flatMap((count, i) => (count === null ? [] : [{ date: addDays("2026-01-01", i), count, target: 100 }])),
  ...over,
});

describe("buildJourneyView", () => {
  it("classifies days and never marks a missed one complete", () => {
    const v = buildJourneyView(journey([100, null, 40, 100, 100, 10]), "2026-01-06");
    expect(v.days.slice(0, 7).map((d) => d.status)).toEqual(["completed", "missed", "incomplete", "completed", "completed", "active", "upcoming"]);
    expect(v).toMatchObject({ dayNumber: 6, completedDays: 3, missedDays: 1, incompleteDays: 1, currentStreak: 2, longestStreak: 2, totalRepetitions: 350 });
    expect(v.progress).toBeCloseTo(350 / 4500);
  });
  it("adds today to the streak once complete", () => {
    expect(buildJourneyView(journey([100, 100, 100]), "2026-01-03").currentStreak).toBe(3);
    expect(buildJourneyView(journey([100, 100, 0]), "2026-01-04").currentStreak).toBe(0);
  });
  it("knows when the journey has not started and when it is over", () => {
    expect(buildJourneyView(journey([]), "2025-12-31")).toMatchObject({ phase: "upcoming", dayNumber: 0, today: null });
    expect(buildJourneyView(journey([]), "2026-02-14").phase).toBe("active");
    expect(buildJourneyView(journey([]), "2026-02-15")).toMatchObject({ phase: "finished", dayNumber: 45, today: null });
    expect(buildJourneyView(journey([100], { totalDays: 1 }), "2026-01-01").phase).toBe("finished");
  });
  it("does not round progress up to 100", () => {
    expect(percent(0.9999)).toBe(99);
    expect(percent(1)).toBe(100);
  });
});

describe("reminders", () => {
  const settings = { ...REMINDER_DEFAULTS, enabled: true };
  const base = { settings, inJourney: true, completedToday: false, minute: h(10, 5) };
  it("builds the default 7 AM to 10 PM schedule", () => {
    expect(reminderSlots(settings)).toEqual([7, 10, 13, 16, 19, 22].map((x) => h(x)));
    expect(reminderSlots({ ...settings, intervalMinutes: 240 })).toEqual([7, 11, 15, 19].map((x) => h(x)));
    expect(reminderSlots({ ...settings, mode: "CUSTOM", customTimes: [h(20), h(6), h(20)] })).toEqual([h(6), h(20)]);
  });
  it("is due only when enabled, in a journey and below target", () => {
    expect(reminderEligibility(base)).toEqual({ send: true, slot: h(10) });
    expect(reminderEligibility({ ...base, settings: { ...settings, enabled: false } })).toMatchObject({ reason: "disabled" });
    expect(reminderEligibility({ ...base, inJourney: false })).toMatchObject({ reason: "no-active-journey" });
    expect(reminderEligibility({ ...base, completedToday: true })).toMatchObject({ reason: "target-reached" });
    expect(reminderEligibility({ ...base, minute: h(6) })).toMatchObject({ reason: "nothing-due" });
    expect(reminderEligibility({ ...base, minute: h(12) })).toMatchObject({ reason: "nothing-due" });
  });
  it("points to today's next slot, or tomorrow's first once done", () => {
    const at = { settings, minute: h(10), todayOpen: true, tomorrowInJourney: true };
    expect(nextReminder(at)).toEqual({ slot: h(13), tomorrow: false });
    expect(nextReminder({ ...at, todayOpen: false })).toEqual({ slot: h(7), tomorrow: true });
    expect(nextReminder({ ...at, minute: h(23) })).toEqual({ slot: h(7), tomorrow: true });
    expect(nextReminder({ ...at, minute: h(23), tomorrowInJourney: false })).toBeNull();
  });
});

describe("validation", () => {
  it("rejects impossible settings", () => {
    const j = { slokaName: "Om", slokaText: "", slokaScript: "SANSKRIT", totalDays: 45, dailyTarget: 1000, startDate: "2026-01-01", allowExtra: false };
    expect(journeyInput.safeParse(j).success).toBe(true);
    for (const bad of [{ totalDays: 0 }, { dailyTarget: 1.5 }, { dailyTarget: -1 }, { startDate: "2026-02-30" }, { slokaName: " " }])
      expect(journeyInput.safeParse({ ...j, ...bad }).success).toBe(false);
    expect(reminderInput.safeParse({ ...REMINDER_DEFAULTS, endMinute: h(6) }).success).toBe(false);
    expect(reminderInput.safeParse({ ...REMINDER_DEFAULTS, mode: "CUSTOM", customTimes: [] }).success).toBe(false);
  });
});
