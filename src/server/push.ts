import * as webpush from "web-push";
import type { PushSubscription as StoredSubscription } from "@/generated/prisma/client";
import { REMINDER_GRACE_MINUTES } from "@/lib/reminders";
import { db } from "./db";
import { AppError } from "./errors";

export interface PushMessage {
  title: string;
  body: string;
  url: string;
  tag: string;
  sound: boolean;
  vibrate: boolean;
}

export type SendPush = (subscription: StoredSubscription, message: PushMessage) => Promise<void>;

/** After this many failures in a row a subscription is treated as dead. */
const MAX_FAILURES = 10;

export const pushConfigured = () => Boolean(process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY);

/** Who push services may contact: a mailto: or https: URL. */
function contact() {
  const site = process.env.VERCEL_PROJECT_PRODUCTION_URL;
  return process.env.VAPID_SUBJECT || (site ? `https://${site}` : "mailto:admin@example.com");
}

const sendWebPush: SendPush = async (subscription, message) => {
  await webpush.sendNotification(
    { endpoint: subscription.endpoint, keys: { p256dh: subscription.p256dh, auth: subscription.auth } },
    JSON.stringify(message),
    {
      vapidDetails: {
        subject: contact(),
        publicKey: process.env.VAPID_PUBLIC_KEY!,
        privateKey: process.env.VAPID_PRIVATE_KEY!,
      },
      // A phone that is off for longer than this skips the stale reminder.
      TTL: REMINDER_GRACE_MINUTES * 60,
      urgency: "high",
      timeout: 10_000,
    },
  );
};

export interface PushReport {
  delivered: number;
  failed: number;
  /** Subscriptions the push service says are gone; removed. */
  expired: number;
}

/** Sends to every device. One failing device never affects the others. */
export async function pushToUser(userId: string, message: PushMessage, send: SendPush = sendWebPush): Promise<PushReport> {
  const subscriptions = await db().pushSubscription.findMany({ where: { userId } });
  const report: PushReport = { delivered: 0, failed: 0, expired: 0 };
  await Promise.all(
    subscriptions.map(async (s) => {
      try {
        await send(s, message);
        report.delivered++;
        await db().pushSubscription.updateMany({ where: { id: s.id }, data: { failureCount: 0, lastSuccessAt: new Date() } });
      } catch (error) {
        const status = (error as { statusCode?: number }).statusCode;
        if (status === 404 || status === 410 || s.failureCount + 1 >= MAX_FAILURES) {
          report.expired++;
          await db().pushSubscription.deleteMany({ where: { id: s.id } });
        } else {
          report.failed++;
          console.error("Push delivery failed", { subscription: s.id, status, message: (error as Error).message });
          await db().pushSubscription.updateMany({ where: { id: s.id }, data: { failureCount: { increment: 1 } } });
        }
      }
    }),
  );
  return report;
}

export async function saveSubscription(
  userId: string,
  input: { endpoint: string; keys: { p256dh: string; auth: string } },
  userAgent: string,
) {
  const data = { userId, p256dh: input.keys.p256dh, auth: input.keys.auth, userAgent: userAgent.slice(0, 300), failureCount: 0 };
  await db().pushSubscription.upsert({
    where: { endpoint: input.endpoint },
    create: { endpoint: input.endpoint, ...data },
    update: data,
  });
}

export async function removeSubscription(userId: string, endpoint: string) {
  await db().pushSubscription.deleteMany({ where: { userId, endpoint } });
}

export async function sendTest(userId: string): Promise<PushReport> {
  if (!pushConfigured()) throw new AppError("Push isn't set up on the server: add the VAPID keys (see README).", 503);
  const settings = await db().reminderSettings.findUnique({ where: { userId } });
  const report = await pushToUser(userId, {
    title: "Sadhana",
    body: "Notifications are working. Your reminders will look like this.",
    url: "/practice",
    tag: "sadhana-test",
    sound: settings?.soundEnabled ?? true,
    vibrate: settings?.vibrationEnabled ?? true,
  });
  if (!report.delivered)
    throw new AppError("The notification couldn't be delivered. Turn notifications off and on again on this device, then retry.", 502);
  return report;
}
