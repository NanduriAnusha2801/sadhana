import { z } from "zod";
import { isValidTimezone } from "./dates";

const minute = z.number().int().min(0).max(1439);
const isoDate = z.iso.date("Choose a valid date");

export const journeyInput = z.object({
  slokaName: z.string().trim().min(1, "Enter the sloka's name").max(120),
  slokaText: z.string().trim().max(5000, "Sloka text is limited to 5,000 characters"),
  slokaScript: z.enum(["TELUGU", "SANSKRIT", "ENGLISH"]),
  totalDays: z.number("Enter the number of days").int("Use a whole number of days").min(1, "At least 1 day").max(366, "At most 366 days"),
  dailyTarget: z
    .number("Enter a daily target")
    .int("Use a whole number of repetitions")
    .min(1, "At least 1 repetition")
    .max(100_000, "At most 100,000 repetitions"),
  startDate: isoDate,
  allowExtra: z.boolean(),
});
export type JourneyInput = z.infer<typeof journeyInput>;

export const journeyPatch = journeyInput.partial();

export const startJourneyInput = journeyInput.extend({
  /** What happens to the journey being replaced, if there is one. */
  previous: z.enum(["archive", "delete"]).default("archive"),
});

const opBase = {
  id: z.uuid(),
  journeyId: z.string().min(1).max(64),
  at: z.iso.datetime(),
};
export const syncInput = z.object({
  ops: z
    .array(
      z.discriminatedUnion("kind", [
        z.object({ ...opBase, kind: z.literal("ADD"), amount: z.number().int().min(1).max(1080) }),
        z.object({ ...opBase, kind: z.literal("UNDO") }),
      ]),
    )
    .max(200),
});

export const preferencesPatch = z
  .object({
    timezone: z.string().refine(isValidTimezone, "Unknown timezone"),
    theme: z.enum(["LIGHT", "DARK", "SYSTEM"]),
    soundEnabled: z.boolean(),
    vibrationEnabled: z.boolean(),
    quickAddEnabled: z.boolean(),
    quickAddAmounts: z
      .array(z.number().int().min(2).max(1080))
      .min(1, "Keep at least one quick-add amount")
      .max(6)
      .transform((a) => [...new Set(a)].sort((x, y) => x - y)),
  })
  .partial();

export const reminderInput = z
  .object({
    enabled: z.boolean(),
    mode: z.enum(["INTERVAL", "CUSTOM"]),
    intervalMinutes: z.number("Enter an interval").int().min(30, "At least 30 minutes apart").max(720, "At most 12 hours apart"),
    startMinute: minute,
    endMinute: minute,
    customTimes: z
      .array(minute)
      .max(24, "At most 24 reminder times")
      .transform((a) => [...new Set(a)].sort((x, y) => x - y)),
    soundEnabled: z.boolean(),
    vibrationEnabled: z.boolean(),
  })
  .refine((r) => r.endMinute > r.startMinute, {
    path: ["endMinute"],
    message: "The end time must be later than the start time",
  })
  .refine((r) => r.mode !== "CUSTOM" || r.customTimes.length > 0, {
    path: ["customTimes"],
    message: "Add at least one reminder time",
  });

export const pushSubscriptionInput = z.object({
  endpoint: z.url({ protocol: /^https$/ }).max(2000),
  keys: z.object({ p256dh: z.string().min(1).max(300), auth: z.string().min(1).max(100) }),
});
export const pushEndpointInput = z.object({ endpoint: z.string().min(1).max(2000) });
