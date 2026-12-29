import { z } from "zod";
import { isValidTimezone } from "./dates";
import { SLOKA_ICONS } from "./icons";

const minute = z.number().int().min(0).max(1439);
const isoDate = z.iso.date("Choose a valid date");

export const planInput = z.object({
  totalDays: z.number("Enter the number of days").int("Use a whole number of days").min(1, "At least 1 day").max(366, "At most 366 days"),
  dailyTarget: z
    .number("Enter a daily target")
    .int("Use a whole number of repetitions")
    .min(1, "At least 1 repetition")
    .max(100_000, "At most 100,000 repetitions"),
  startDate: isoDate,
  allowExtra: z.boolean(),
});
export type PlanInput = z.infer<typeof planInput>;

export const detailsInput = z.object({
  name: z.string().trim().min(1, "Enter the sloka's name").max(120),
  text: z.string().trim().max(5000, "Sloka text is limited to 5,000 characters"),
  script: z.enum(["TELUGU", "SANSKRIT", "ENGLISH"]),
  description: z.string().trim().max(500, "Keep the description under 500 characters"),
  icon: z.enum(SLOKA_ICONS),
});

const opBase = {
  id: z.uuid(),
  slokaId: z.string().min(1).max(64).optional(),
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
    message: z.string().trim().max(160, "Keep the message under 160 characters"),
  })
  .refine((r) => r.endMinute > r.startMinute, {
    path: ["endMinute"],
    message: "The end time must be later than the start time",
  })
  .refine((r) => r.mode !== "CUSTOM" || r.customTimes.length > 0, {
    path: ["customTimes"],
    message: "Add at least one reminder time",
  });

export const createSlokaInput = z.object({
  /** Made by the client, so retrying a lost request can't add it twice. */
  id: z.uuid(),
  details: detailsInput,
  plan: planInput,
  reminders: reminderInput,
});

export const updateSlokaInput = z.object({
  details: detailsInput.optional(),
  plan: planInput.optional(),
  reminders: reminderInput.optional(),
});

export const slokaAction = z.discriminatedUnion("action", [
  z.object({ action: z.literal("pause") }),
  z.object({ action: z.literal("resume") }),
  z.object({ action: z.literal("reset-today") }),
  z.object({ action: z.literal("archive") }),
  z.object({ action: z.literal("extend"), days: z.number("Enter the number of days").int("Use a whole number of days").min(1, "At least 1 day").max(365) }),
  /** What happens to the journey being replaced. */
  z.object({ action: z.literal("restart"), plan: planInput, previous: z.enum(["archive", "delete"]).default("archive") }),
]);

/** Six or more digits, or a phrase of eight or more characters. */
export const newPasscode = z
  .string()
  .max(128, "Use at most 128 characters")
  .transform((p) => p.normalize("NFKC"))
  .superRefine((p, ctx) => {
    const fail = (message: string) => ctx.addIssue({ code: "custom", message });
    if (/^\d+$/.test(p)) {
      if (p.length < 6) return fail("A PIN needs at least 6 digits");
      const steps = new Set([...p].slice(1).map((d, i) => Number(d) - Number(p[i])));
      if (steps.size === 1 && [0, 1, -1].includes([...steps][0])) fail("That PIN is too easy to guess");
    } else if (p.trim().length < 8) fail("Use at least 8 characters, or 6 or more digits");
    else if (new Set(p).size < 4) fail("That passphrase is too easy to guess");
  });
export const passcodeAttempt = z.string().max(128).transform((p) => p.normalize("NFKC"));
export const autoLock = z.number().int().min(1).max(1440).nullable();

export const pushSubscriptionInput = z.object({
  endpoint: z.url({ protocol: /^https$/ }).max(2000),
  keys: z.object({ p256dh: z.string().min(1).max(300), auth: z.string().min(1).max(100) }),
});
export const pushEndpointInput = z.object({ endpoint: z.string().min(1).max(2000) });
