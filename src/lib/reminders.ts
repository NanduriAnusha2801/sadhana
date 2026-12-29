import type { ReminderPreferences } from "./types";

/**
 * Schedulers run late (GitHub Actions routinely, Vercel Hobby by up to an
 * hour), so a slot stays sendable for this long after its time.
 */
export const REMINDER_GRACE_MINUTES = 90;

export const REMINDER_MESSAGES = [
  "A gentle reminder to continue your Sadhana.",
  "Take a few peaceful moments for your daily practice.",
  "Your daily chanting journey is waiting for you.",
];

type Schedule = Pick<
  ReminderPreferences,
  "mode" | "intervalMinutes" | "startMinute" | "endMinute" | "customTimes"
>;

/** Reminder times for a day, as minutes after local midnight. */
export function reminderSlots(s: Schedule): number[] {
  if (s.mode === "CUSTOM") return [...new Set(s.customTimes)].sort((a, b) => a - b);
  const slots: number[] = [];
  if (s.intervalMinutes <= 0) return slots;
  for (let m = s.startMinute; m <= s.endMinute; m += s.intervalMinutes) slots.push(m);
  return slots;
}

export type Eligibility =
  | { send: true; slot: number }
  | { send: false; reason: "disabled" | "no-active-journey" | "target-reached" | "nothing-due" };

export function reminderEligibility(input: {
  settings: ReminderPreferences;
  inJourney: boolean;
  completedToday: boolean;
  minute: number;
}): Eligibility {
  if (!input.settings.enabled) return { send: false, reason: "disabled" };
  if (!input.inJourney) return { send: false, reason: "no-active-journey" };
  if (input.completedToday) return { send: false, reason: "target-reached" };
  // Only the most recent slot counts, so an outage never causes a burst.
  const slot = reminderSlots(input.settings).findLast((s) => s <= input.minute);
  if (slot === undefined || input.minute - slot > REMINDER_GRACE_MINUTES)
    return { send: false, reason: "nothing-due" };
  return { send: true, slot };
}

export function nextReminder(input: {
  settings: ReminderPreferences;
  minute: number;
  /** Today is in the journey and the target is not reached yet. */
  todayOpen: boolean;
  tomorrowInJourney: boolean;
}): { slot: number; tomorrow: boolean } | null {
  if (!input.settings.enabled) return null;
  const slots = reminderSlots(input.settings);
  const later = input.todayOpen ? slots.find((s) => s > input.minute) : undefined;
  if (later !== undefined) return { slot: later, tomorrow: false };
  if (input.tomorrowInJourney && slots.length) return { slot: slots[0], tomorrow: true };
  return null;
}
