/* Sadhana service worker: offline pages, and reminders while the app is closed. */
const VERSION = new URL(self.location.href).searchParams.get("v") || "dev";
const CACHE = `sadhana-${VERSION}`;
const CACHING = VERSION !== "dev";
const BASE_PAGES = ["/", "/practice", "/journey", "/reminders", "/settings", "/slokas/new"];
/** Pages of single slokas are kept too, each only under its own address. */
const keeps = (path) => BASE_PAGES.includes(path) || /^\/(practice|slokas)\/[^/]+(\/edit)?$/.test(path);
/** Raised on locking, so a download in progress can't bring pages back. */
let epoch = 0;
const ASSETS = ["/beads/rudraksha.webp", "/beads/bead.webp", "/icons/icon-192.png", "/manifest.webmanifest"];
const isAsset = (path) => path.startsWith("/_next/static/") || path.startsWith("/beads/") || path.startsWith("/icons/") || path === "/manifest.webmanifest";
const usable = (r) => r.ok && !r.redirected && r.type === "basic";

/** Stores each page along with the scripts, styles and fonts it names. */
async function warm(pages) {
  const started = epoch;
  const cache = await caches.open(CACHE);
  const assets = new Set(ASSETS);
  await Promise.all(
    pages.map(async (page) => {
      const response = await fetch(page, { cache: "no-store" });
      if (!usable(response)) return;
      const html = await response.clone().text();
      if (started !== epoch) return;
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
  const { type, pages = [] } = event.data || {};
  if (type === "forget") {
    epoch++;
    event.waitUntil(
      (async () => {
        const cache = await caches.open(CACHE);
        for (const saved of await cache.keys()) if (keeps(new URL(saved.url).pathname)) await cache.delete(saved);
      })(),
    );
    return;
  }
  if (type !== "save-offline" || !CACHING) return;
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE);
      const wanted = [...BASE_PAGES, ...pages];
      // Slokas since deleted or archived.
      for (const saved of await cache.keys()) {
        const path = new URL(saved.url).pathname;
        if (keeps(path) && !wanted.includes(path.replace(/\/edit$/, ""))) await cache.delete(saved);
      }
      const missing = [];
      for (const page of wanted) if (!(await cache.match(page))) missing.push(page);
      if (missing.length) await warm(missing);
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
          const started = epoch;
          const response = await fetch(request);
          if (keeps(url.pathname) && usable(response) && started === epoch) event.waitUntil(cache.put(url.pathname, response.clone()));
          return response;
        } catch {
          return (
            (await cache.match(url.pathname)) ||
            (url.pathname !== "/" && (await cache.match("/")) && Response.redirect("/", 302)) ||
            new Response("<!doctype html><meta name=viewport content='width=device-width'><p style='font:18px system-ui;padding:2rem'>You're offline. Sadhana is locked or not yet saved on this device, so connect once to open it. Any taps you made are safe.", {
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
