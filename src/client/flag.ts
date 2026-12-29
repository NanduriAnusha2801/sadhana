import { useSyncExternalStore } from "react";

const CHANGED = "sadhana:flag";

/** A yes/no remembered on this device. */
export function useFlag(key: string): [boolean, (on: boolean) => void] {
  const on = useSyncExternalStore(
    (changed) => {
      window.addEventListener(CHANGED, changed);
      window.addEventListener("storage", changed);
      return () => {
        window.removeEventListener(CHANGED, changed);
        window.removeEventListener("storage", changed);
      };
    },
    () => localStorage.getItem(key) === "1",
    () => false,
  );
  return [
    on,
    (next) => {
      if (next) localStorage.setItem(key, "1");
      else localStorage.removeItem(key);
      window.dispatchEvent(new Event(CHANGED));
    },
  ];
}
