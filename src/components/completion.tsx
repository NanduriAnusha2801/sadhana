"use client";

import { motion, useReducedMotion } from "framer-motion";
import Link from "next/link";
import { useEffect, useRef } from "react";
import type { SlokaView } from "@/client/practice";
import { num } from "@/lib/format";
import type { JourneyDay } from "@/lib/journey";
import { Diya } from "./diya";

const PARTICLES = Array.from({ length: 26 }, (_, i) => ({
  x: ((i * 61) % 100) - 50,
  rise: 45 + ((i * 37) % 45),
  size: 3 + ((i * 7) % 5),
  delay: 0.5 + ((i * 13) % 26) / 13,
}));

interface Props {
  sloka: SlokaView;
  today: JourneyDay;
  total: number;
  finished: boolean;
  /** The only sloka in practice. */
  only: boolean;
  /** Another one still waiting today. */
  next?: SlokaView;
  onNext: () => void;
  onClose: () => void;
}

export function Completion({ sloka, today, total, finished, only, next, onNext, onClose }: Props) {
  const still = useReducedMotion();
  const dialog = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    dialog.current?.focus();
    const key = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", key);
    return () => {
      window.removeEventListener("keydown", key);
      before?.focus();
    };
  }, [onClose]);

  return (
    <motion.div
      ref={dialog}
      role="dialog"
      aria-modal="true"
      aria-labelledby="complete-title"
      tabIndex={-1}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: still ? 0 : 0.6 }}
      className="fixed inset-0 z-40 grid place-items-center overflow-y-auto bg-[#2a0b0c] py-[max(1rem,env(safe-area-inset-bottom))] px-6 text-center text-[#fbe9c8] outline-none"
      style={{ backgroundImage: "radial-gradient(circle at 50% 40%, #6d2417, transparent 62%)" }}
    >
      {!still &&
        PARTICLES.map((p, i) => (
          <motion.span
            key={i}
            aria-hidden
            className="absolute top-[42%] left-1/2 rounded-full bg-[#ffcf70]"
            style={{ width: p.size, height: p.size }}
            initial={{ opacity: 0, x: 0, y: 0 }}
            animate={{ opacity: [0, 0.9, 0], x: `${p.x * 0.7}vw`, y: `${-p.rise}vh` }}
            transition={{ duration: 4.5, delay: p.delay, repeat: 2, ease: "easeOut" }}
          />
        ))}
      <motion.div className="relative max-w-md break-words" initial={still ? false : { scale: 0.94, y: 14 }} animate={{ scale: 1, y: 0 }} transition={{ duration: 0.9, ease: [0.2, 0.8, 0.2, 1] }}>
        <Diya className="mx-auto w-52 short:w-24" />
        <h2 id="complete-title" className="mt-6 text-4xl leading-tight">
          {finished ? `Your ${sloka.journey.totalDays}-day journey${only ? "" : ` with ${sloka.name}`} is complete.` : only ? "Today\u2019s Sadhana is complete." : `${sloka.name} is complete for today.`}
        </h2>
        <p className="mt-4 text-xl opacity-85">
          {num(today.count)} repetitions today, {num(total)} on this journey.
        </p>
        <p className="mt-2 opacity-75">{finished ? "May its peace stay with you." : only ? "Reminders rest until tomorrow." : next ? "Its reminders rest until tomorrow." : "Every practice of today is complete."}</p>
        <div className="mt-9 flex flex-wrap justify-center gap-3">
          {next ? (
            <button type="button" onClick={onNext} className="btn bg-[#f0a04b] text-[#2a0d08]">
              Continue with {next.name}
            </button>
          ) : (
            <Link href={`/slokas/${sloka.id}${finished ? "#manage" : ""}`} className="btn bg-[#f0a04b] text-[#2a0d08]">
              {finished ? "Extend or begin again" : "See your journey"}
            </Link>
          )}
          <button type="button" onClick={onClose} className="btn border border-[#fbe9c8]/40">
            Close
          </button>
        </div>
      </motion.div>
    </motion.div>
  );
}
