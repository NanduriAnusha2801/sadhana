import type { IsoDate } from "./dates";

export type SlokaScript = "TELUGU" | "SANSKRIT" | "ENGLISH";
export type Theme = "LIGHT" | "DARK" | "SYSTEM";
export type ReminderMode = "INTERVAL" | "CUSTOM";

export interface DayRecord {
  date: IsoDate;
  count: number;
  target: number;
}

/** Days from `from` up to, not including, `to`. Null: still paused. */
export interface Pause {
  from: IsoDate;
  to: IsoDate | null;
}

export interface JourneyData {
  id: string;
  totalDays: number;
  dailyTarget: number;
  allowExtra: boolean;
  startDate: IsoDate;
  archivedOn: IsoDate | null;
  records: DayRecord[];
  pauses: Pause[];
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
  /** Empty: a built-in gentle message. */
  message: string;
}

export interface SlokaDetails {
  name: string;
  text: string;
  script: SlokaScript;
  description: string;
  icon: string;
}

/** A sloka in practice, with its current journey. */
export interface SlokaData extends SlokaDetails {
  id: string;
  reminders: ReminderPreferences;
  journey: JourneyData;
  /** Today's latest events, oldest first. */
  recentEvents: RecentEvent[];
}

export interface SlokaHistory extends SlokaDetails {
  id: string;
  archived: boolean;
  /** Newest first, without the current journey. */
  earlier: JourneyData[];
}

export interface SecurityState {
  passcodeSet: boolean;
  numeric: boolean;
  autoLockMinutes: number | null;
  /** The server has a recovery key (APP_PASSCODE). */
  recoveryAvailable: boolean;
  /** This device signed in with it, so a new passcode is due. Null: as before. */
  viaRecovery: boolean | null;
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
  slokas: SlokaData[];
  security: SecurityState;
  vapidPublicKey: string | null;
}

/** A tap waiting to reach the server. `id` makes delivery idempotent. */
export type CountOp = {
  id: string;
  slokaId?: string;
  journeyId: string;
  /** ISO instant of the tap, corrected for device clock skew. */
  at: string;
} & ({ kind: "ADD"; amount: number } | { kind: "UNDO" });

export type OpOutcome = "applied" | "duplicate" | "capped" | "nothing-to-undo" | "rejected";

export interface SyncResult {
  snapshot: Snapshot;
  results: { id: string; outcome: OpOutcome; applied: number }[];
}
