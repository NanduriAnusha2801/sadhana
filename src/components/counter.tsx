"use client";

import { motion, useReducedMotion } from "framer-motion";
import type { JourneyDay } from "@/lib/journey";
import { num } from "@/lib/format";
import { MALA_ASPECT, MALA_INNER, Mala } from "./mala";

/** The mala with the progress ring and count inside it. */
export function Counter({ day, pressed }: { day: JourneyDay; pressed?: boolean }) {
  const still = useReducedMotion();
  const fraction = Math.min(1, day.count / day.target);
  const c = { cx: 50, cy: MALA_INNER.cy * 100, r: MALA_INNER.r * 100, fill: "none" };
  const left = Math.max(0, day.target - day.count);
  return (
    <div className="@container relative w-full select-none">
      <Mala position={day.count} pressed={pressed} />
      <svg viewBox={`0 0 100 ${MALA_ASPECT * 100}`} className="pointer-events-none absolute inset-0" aria-hidden>
        <circle {...c} stroke="var(--track)" strokeWidth="1.5" />
        <motion.circle
          {...c}
          stroke="var(--saffron)"
          strokeWidth="1.5"
          strokeLinecap="round"
          transform={`rotate(-90 50 ${c.cy})`}
          initial={false}
          animate={{ pathLength: fraction, opacity: fraction > 0 ? 1 : 0 }}
          transition={still ? { duration: 0 } : { type: "spring", stiffness: 120, damping: 22 }}
        />
      </svg>
      <div
        className="pointer-events-none absolute inset-x-0 flex -translate-y-1/2 flex-col items-center text-center"
        style={{ top: `${(MALA_INNER.cy / MALA_ASPECT) * 100}%` }}
      >
        <span data-testid="count" className="font-display text-[19cqw] leading-none tabular-nums">
          {num(day.count)}
        </span>
        <span className="mt-[1.5cqw] text-[max(1rem,4.6cqw)] text-soft">of {num(day.target)}</span>
        <span className="mt-[0.5cqw] text-[max(0.875rem,3.8cqw)] text-soft">{left ? `${num(left)} left` : "Complete"}</span>
      </div>
    </div>
  );
}
