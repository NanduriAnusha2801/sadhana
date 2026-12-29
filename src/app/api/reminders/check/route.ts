import { forUser } from "@/server/http";
import { pushConfigured } from "@/server/push";
import { runReminders } from "@/server/reminders";

/**
 * Called by an open app when a reminder time passes, as a backup for a slow
 * scheduler. Slots are claimed in the database, so it can't double-send.
 */
export const POST = () =>
  forUser(async (userId) => (pushConfigured() ? runReminders({ userId }) : { checked: 0, outcomes: {} }));
