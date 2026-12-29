import { api } from "./api";

export type PushSupport = "ready" | "needs-install" | "unsupported" | "denied";

export const isStandalone = () =>
  window.matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;

export const isIos = () => /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);

export function pushSupport(): PushSupport {
  if (isIos() && !isStandalone()) return "needs-install";
  if (!("serviceWorker" in navigator && "PushManager" in window && "Notification" in window)) return "unsupported";
  return Notification.permission === "denied" ? "denied" : "ready";
}

function decodeKey(key: string) {
  const raw = atob(key.replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

const save = (s: PushSubscription) => {
  const { endpoint, keys } = s.toJSON();
  return api("/api/push/subscriptions", "POST", { endpoint, keys });
};

async function subscribe(vapidKey: string) {
  const registration = await navigator.serviceWorker.ready;
  const options = { userVisibleOnly: true, applicationServerKey: decodeKey(vapidKey) };
  try {
    return await registration.pushManager.subscribe(options);
  } catch (error) {
    // The server's key changed since this device subscribed.
    const old = await registration.pushManager.getSubscription();
    if (!old) throw error;
    await old.unsubscribe();
    return registration.pushManager.subscribe(options);
  }
}

export async function currentSubscription() {
  const registration = await navigator.serviceWorker.getRegistration();
  return (await registration?.pushManager?.getSubscription()) ?? null;
}

/** Asks permission (must run from a tap) and registers this device. */
export async function enablePush(vapidKey: string) {
  const permission = await Notification.requestPermission();
  if (permission !== "granted")
    throw new Error(permission === "denied" ? "Notifications are blocked for this site." : "Notifications weren't allowed. Tap again and choose Allow.");
  let subscription: PushSubscription;
  try {
    // A new browser's first registration can take most of a minute, and some
    // never answer when their push service is unreachable.
    subscription = await Promise.race([
      subscribe(vapidKey),
      new Promise<never>((_, fail) => setTimeout(() => fail(new Error("timeout")), 60_000)),
    ]);
  } catch {
    throw new Error("This browser couldn't register for notifications. Check your connection, and that the browser's push messaging isn't turned off.");
  }
  await save(subscription);
}

export async function disablePush() {
  const subscription = await currentSubscription();
  if (!subscription) return;
  await api("/api/push/subscriptions", "DELETE", { endpoint: subscription.endpoint });
  await subscription.unsubscribe();
}

/** On launch: replaces an expired subscription and re-registers a dropped one. */
export async function healPush(vapidKey: string | null, wanted: boolean) {
  if (!vapidKey || !wanted || pushSupport() !== "ready" || Notification.permission !== "granted") return;
  if (localStorage.getItem("sadhana:push-off")) return;
  await save(await subscribe(vapidKey));
}
