"use client";

import { useEffect } from "react";
import { usePractice } from "@/client/practice";
import { healPush } from "@/client/push";

export interface InstallPrompt extends Event {
  prompt: () => Promise<void>;
}
let installPrompt: InstallPrompt | null = null;
const listeners = new Set<() => void>();
const announce = (e: InstallPrompt | null) => {
  installPrompt = e;
  listeners.forEach((l) => l());
};
export const installStore = {
  subscribe: (l: () => void) => {
    listeners.add(l);
    return () => void listeners.delete(l);
  },
  get: () => installPrompt,
  clear: () => announce(null),
};

export function PwaSetup() {
  const { vapidPublicKey, slokas } = usePractice();
  const ids = slokas.map((s) => s.id).join();
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    const pages = ids ? ids.split(",").flatMap((id) => [`/practice/${id}`, `/slokas/${id}`]) : [];
    navigator.serviceWorker.ready.then((r) => r.active?.postMessage({ type: "save-offline", pages })).catch(() => {});
  }, [ids]);

  useEffect(() => {
    const offer = (e: Event) => {
      e.preventDefault();
      announce(e as InstallPrompt);
    };
    const installed = () => announce(null);
    window.addEventListener("beforeinstallprompt", offer);
    window.addEventListener("appinstalled", installed);
    if ("serviceWorker" in navigator) {
      const version = process.env.NODE_ENV === "production" ? process.env.NEXT_PUBLIC_BUILD_ID : "dev";
      navigator.serviceWorker
        .register(`/sw.js?v=${version}`)
        .then(() => navigator.serviceWorker.ready)
        .then(() => healPush(vapidPublicKey, slokas.some((s) => s.reminders.enabled)))
        .catch((error) => console.warn("Service worker or push setup failed", error));
    }
    return () => {
      window.removeEventListener("beforeinstallprompt", offer);
      window.removeEventListener("appinstalled", installed);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per launch
  }, []);
  return null;
}
