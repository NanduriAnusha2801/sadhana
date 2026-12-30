"use client";

import { Bell, CalendarDays, CircleDot, House, Settings, X } from "lucide-react";
import { AnimatePresence, motion } from "framer-motion";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { usePractice } from "@/client/practice";
import { plural } from "@/lib/format";
import { AutoLock, LockScreen } from "./lock";
import { PwaSetup } from "./pwa";

const LINKS = [
  { href: "/", label: "Today", icon: House },
  { href: "/journey", label: "Journey", icon: CalendarDays },
  { href: "/practice", label: "Chant", icon: CircleDot },
  { href: "/reminders", label: "Reminders", icon: Bell },
  { href: "/settings", label: "Settings", icon: Settings },
];

/** Sloka pages sit under Journey, and each mala under Chant. */
const isCurrent = (path: string, href: string) => path === href || (href !== "/" && path.startsWith(`${href}/`)) || (href === "/journey" && path.startsWith("/slokas/"));

export function Shell({ children }: { children: ReactNode }) {
  const path = usePathname();
  const { online, waiting, notice, notify, locked, security, toast } = usePractice();
  if (locked) return <LockScreen />;
  return (
    <div className="lg:grid lg:grid-cols-[15rem_1fr]">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-paper focus:p-3">
        Skip to content
      </a>
      <aside className="sticky top-0 hidden h-dvh flex-col border-r border-line px-5 py-8 lg:flex">
        <p className="px-3 font-display text-3xl text-kumkum">Sadhana</p>
        <p className="px-3 text-soft">Sacred daily practice</p>
        <nav aria-label="Main" className="mt-10 space-y-1">
          {LINKS.map(({ href, label, icon: Icon }) => (
            <Link key={href} href={href} aria-current={isCurrent(path, href) ? "page" : undefined} className="flex min-h-12 items-center gap-3 rounded-lg px-3 text-lg text-soft hover:text-ink aria-[current]:bg-gold/15 aria-[current]:text-ink">
              <Icon size={21} strokeWidth={1.7} aria-hidden /> {label}
            </Link>
          ))}
        </nav>
      </aside>

      <div className="min-w-0 pt-[env(safe-area-inset-top)] pr-[env(safe-area-inset-right)] pl-[env(safe-area-inset-left)]">
        {(!online || notice) && (
          <div role="status" className="flex items-center justify-between gap-3 border-b border-line bg-gold/15 px-5 py-2.5">
            <p>{notice ?? (waiting ? `Offline. ${plural(waiting, "tap")} saved on this device, to be added when you reconnect.` : "Offline. You can keep counting; taps are saved on this device.")}</p>
            {notice && (
              <button aria-label="Dismiss message" className="-m-1 grid size-11 shrink-0 place-items-center" onClick={() => notify(null)}>
                <X size={20} />
              </button>
            )}
          </div>
        )}
        {security.viaRecovery && (
          <p role="status" className="border-b border-line bg-gold/15 px-5 py-2.5">
            You signed in with the recovery key.{" "}
            <Link href="/settings#security" className="font-medium underline underline-offset-4">
              Choose a new passcode
            </Link>
          </p>
        )}
        <main id="main" className="mx-auto max-w-5xl px-5 pt-7 pb-[calc(8rem+env(safe-area-inset-bottom))] lg:px-10 lg:py-12">
          {children}
        </main>
      </div>

      <nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-20 grid grid-cols-5 border-t border-line bg-paper/95 pr-[env(safe-area-inset-right)] pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)] backdrop-blur lg:hidden">
        {LINKS.map(({ href, label, icon: Icon }) => (
          <Link key={href} href={href} aria-current={isCurrent(path, href) ? "page" : undefined} className="flex min-h-16 flex-col items-center justify-center gap-1 text-[0.8125rem] text-soft aria-[current]:font-semibold aria-[current]:text-kumkum">
            <Icon size={22} strokeWidth={isCurrent(path, href) ? 2.2 : 1.6} aria-hidden /> {label}
          </Link>
        ))}
      </nav>
      <div role="status" className="pointer-events-none fixed inset-x-0 bottom-[calc(5rem+env(safe-area-inset-bottom))] z-40 grid place-items-center px-5 lg:bottom-8">
        <AnimatePresence>
          {toast && (
            <motion.p key={toast} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="max-w-md rounded-full bg-ink px-6 py-3 break-words text-ground shadow-lg">
              {toast}
            </motion.p>
          )}
        </AnimatePresence>
      </div>
      <AutoLock />
      <PwaSetup />
    </div>
  );
}
