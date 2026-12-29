/* Sadhana service worker: offline pages, and reminders while the app is closed. */
const VERSION = new URL(self.location.href).searchParams.get("v") || "dev";
const CACHE = `sadhana-${VERSION}`;
const CACHING = VERSION !== "dev";
const PAGES = ["/", "/practice", "/journey", "/reminders", "/settings"];
const ASSETS = ["/beads/rudraksha.webp", "/beads/bead.webp", "/icons/icon-192.png", "/manifest.webmanifest"];
const isAsset = (path) => path.startsWith("/_next/static/") || path.startsWith("/beads/") || path.startsWith("/icons/") || path === "/manifest.webmanifest";
const usable = (r) => r.ok && !r.redirected && r.type === "basic";

/** Stores each page along with the scripts, styles and fonts it names. */
async function warm() {
  const cache = await caches.open(CACHE);
  const assets = new Set(ASSETS);
  await Promise.all(
    PAGES.map(async (page) => {
      const response = await fetch(page, { cache: "no-store" });
      if (!usable(response)) return;
      const html = await response.clone().text();
      await cache.put(page, response);
      for (const [path] of html.matchAll(/\/_next\/static\/[^"'\\\s)<>]+/g)) assets.add(path);
    }),
  );
  await Promise.all(
    [...assets].map(async (path) => {
      if (await cache.match(path)) return;
      const response = await fetch(path);
      if (!usable(response)) return;
      if (path.includes(".css")) {
        const css = await response.clone().text();
        for (const [, ref] of css.matchAll(/url\(["']?([^"')]+\.woff2)["']?\)/g)) {
          const font = new URL(ref, response.url);
          // Indic fonts are large; the browser caches those it really uses.
          if (font.origin === self.location.origin && assets.has(font.pathname)) await cache.add(font.pathname).catch(() => {});
        }
      }
      await cache.put(path, response);
    }),
  );
}

self.addEventListener("install", () => self.skipWaiting());

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys()) if (key.startsWith("sadhana-") && key !== CACHE) await caches.delete(key);
      await self.clients.claim();
    })(),
  );
});

/* The app asks for this on launch. Kept out of "activate", which would make
   push registration wait for every page to download. */
self.addEventListener("message", (event) => {
  if (event.data !== "save-offline" || !CACHING) return;
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE);
      const saved = await Promise.all(PAGES.map((page) => cache.match(page)));
      if (saved.some((page) => !page)) await warm();
    })().catch(() => {}),
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (!CACHING || request.method !== "GET" || url.origin !== self.location.origin) return;

  if (isAsset(url.pathname)) {
    event.respondWith(
      (async () => {
        const cache = await caches.open(CACHE);
        const hit = await cache.match(request);
        if (hit) return hit;
        const response = await fetch(request);
        if (usable(response)) event.waitUntil(cache.put(request, response.clone()));
        return response;
      })(),
    );
  } else if (request.mode === "navigate") {
    event.respondWith(
      (async () => {
        const cache = await caches.open(CACHE);
        try {
          const response = await fetch(request);
          if (PAGES.includes(url.pathname) && usable(response)) event.waitUntil(cache.put(url.pathname, response.clone()));
          return response;
        } catch {
          return (
            (await cache.match(url.pathname)) ||
            (await cache.match("/practice")) ||
            new Response("<!doctype html><meta name=viewport content='width=device-width'><p style='font:18px system-ui;padding:2rem'>You're offline, and this device hasn't saved Sadhana yet. Open it once while connected.", {
              status: 503,
              headers: { "Content-Type": "text/html; charset=utf-8" },
            })
          );
        }
      })(),
    );
  }
});

self.addEventListener("push", (event) => {
  let m = {};
  try {
    m = event.data.json();
  } catch {}
  const options = {
    body: m.body || "A gentle reminder to continue your Sadhana.",
    icon: "/icons/icon-192.png",
    badge: "/icons/badge-96.png",
    tag: m.tag || "sadhana-reminder",
    renotify: true,
    data: { url: m.url || "/practice" },
  };
  // Browsers reject "silent" together with a vibration pattern.
  if (m.sound === false) options.silent = true;
  else if (m.vibrate !== false) options.vibrate = [120, 80, 120];
  event.waitUntil(self.registration.showNotification(m.title || "Sadhana", options));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = new URL(event.notification.data?.url || "/practice", self.location.origin).href;
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      const open = windows.find((w) => new URL(w.url).pathname === new URL(url).pathname) || windows[0];
      if (!open) return self.clients.openWindow(url);
      await open.focus();
      if (open.url !== url) await open.navigate(url).catch(() => self.clients.openWindow(url));
    })(),
  );
});

/* The browser replaced this device's subscription: tell the server. */
self.addEventListener("pushsubscriptionchange", (event) => {
  event.waitUntil(
    (async () => {
      const key = event.oldSubscription?.options?.applicationServerKey;
      const next = event.newSubscription || (key && (await self.registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key })));
      if (!next) return;
      const { endpoint, keys } = next.toJSON();
      await fetch("/api/push/subscriptions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ endpoint, keys }),
      });
    })(),
  );
});
