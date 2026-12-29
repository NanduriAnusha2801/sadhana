import type { IsoDate } from "./dates";

export type SlokaScript = "TELUGU" | "SANSKRIT" | "ENGLISH";
export type Theme = "LIGHT" | "DARK" | "SYSTEM";
export type ReminderMode = "INTERVAL" | "CUSTOM";

export interface DayRecord {
  date: IsoDate;
  count: number;
  target: number;
}

export interface JourneyData {
  id: string;
  slokaName: string;
  slokaText: string;
  slokaScript: SlokaScript;
  totalDays: number;
  dailyTarget: number;
  allowExtra: boolean;
  startDate: IsoDate;
  archivedOn: IsoDate | null;
  records: DayRecord[];
}

export interface Preferences {
  timezone: string;
  theme: Theme;
  soundEnabled: boolean;
  vibrationEnabled: boolean;
  quickAddEnabled: boolean;
  quickAddAmounts: number[];
}

export interface ReminderPreferences {
  enabled: boolean;
  mode: ReminderMode;
  intervalMinutes: number;
  startMinute: number;
  endMinute: number;
  customTimes: number[];
  soundEnabled: boolean;
  vibrationEnabled: boolean;
}

/** A repetition event as stored on the server, newest last. */
export interface RecentEvent {
  id: string;
  applied: number;
  /** An ADD that has not been undone, i.e. something undo can reverse. */
  undoable: boolean;
}

/** Everything the UI needs. All statistics are derived from this. */
export interface Snapshot {
  serverNow: string;
  today: IsoDate;
  preferences: Preferences;
  reminders: ReminderPreferences;
  journey: JourneyData | null;
  recentEvents: RecentEvent[];
  vapidPublicKey: string | null;
}

/** A tap waiting to reach the server. `id` makes delivery idempotent. */
export type CountOp = {
  id: string;
  journeyId: string;
  /** ISO instant of the tap, corrected for device clock skew. */
  at: string;
} & ({ kind: "ADD"; amount: number } | { kind: "UNDO" });

export type OpOutcome = "applied" | "duplicate" | "capped" | "nothing-to-undo" | "rejected";

export interface SyncResult {
  snapshot: Snapshot;
  results: { id: string; outcome: OpOutcome; applied: number }[];
}
