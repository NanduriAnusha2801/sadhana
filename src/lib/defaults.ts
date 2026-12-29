import type { Preferences, ReminderPreferences } from "./types";

/** Starting values only. Every one of these is editable in the app. */
export const JOURNEY_DEFAULTS = { totalDays: 45, dailyTarget: 1000 } as const;

export const PREFERENCE_DEFAULTS: Preferences = {
  timezone: "Asia/Kolkata",
  theme: "LIGHT",
  soundEnabled: true,
  vibrationEnabled: true,
  quickAddEnabled: false,
  quickAddAmounts: [10, 27, 54, 108],
};

export const REMINDER_DEFAULTS: ReminderPreferences = {
  enabled: true,
  mode: "INTERVAL",
  intervalMinutes: 180,
  startMinute: 7 * 60,
  endMinute: 22 * 60,
  customTimes: [7, 10, 13, 16, 19, 22].map((h) => h * 60),
  soundEnabled: true,
  vibrationEnabled: true,
  message: "",
};

/** Choices for locking after inactivity, in minutes. */
export const AUTO_LOCK_CHOICES = [1, 5, 15, 30, 60, 240];

/** Two taps closer together than this are a bounce, not two repetitions. */
export const TAP_GUARD_MS = 150;

export const MALA_BEADS = 108;
