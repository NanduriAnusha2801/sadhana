"use client";

import { useState } from "react";
import { formatDate } from "@/lib/dates";
import { num } from "@/lib/format";
import type { JourneyDay } from "@/lib/journey";

export const STATUS_LABEL = {
  completed: "Completed",
  incomplete: "Incomplete",
  missed: "Missed",
  active: "Today",
  upcoming: "Upcoming",
} as const;

export function DayBead({ day }: { day: Pick<JourneyDay, "status" | "count" | "target"> }) {
  const turn = `${Math.min(1, day.count / day.target) * 360}deg`;
  switch (day.status) {
    case "completed":
      return <span className="size-9 bg-[url(/beads/bead.webp)] bg-contain bg-center drop-shadow-sm" />;
    case "active":
    case "incomplete": {
      const color = day.status === "active" ? "var(--saffron)" : "var(--gold)";
      return (
        <span
          className="grid size-8 place-items-center rounded-full"
          style={{ background: `conic-gradient(${color} ${turn}, var(--track) 0)`, boxShadow: day.status === "active" ? "0 0 0 4px var(--halo)" : undefined }}
        >
          <span className="size-5 rounded-full bg-paper" />
        </span>
      );
    }
    case "missed":
      return <span className="size-7 rounded-full border-2 border-dashed border-soft/60 bg-ground" />;
    default:
      return <span className="size-3 rounded-full border border-gold/60 bg-ground" />;
  }
}

/** The journey as beads on a thread, one per day. Tap a bead for details. */
export function Garland({ days, selected: initial }: { days: JourneyDay[]; selected?: number }) {
  const [selected, setSelected] = useState(initial ?? 1);
  const day = days[Math.min(selected, days.length) - 1];
  return (
    <div>
      <div className="grid grid-cols-[repeat(auto-fill,minmax(2.75rem,1fr))] gap-y-3">
        {days.map((d) => (
          <button
            key={d.day}
            onClick={() => setSelected(d.day)}
            aria-pressed={d.day === day.day}
            aria-label={`Day ${d.day}, ${formatDate(d.date)}: ${STATUS_LABEL[d.status]}, ${num(d.count)} of ${num(d.target)}`}
            className="group flex flex-col items-center rounded-lg pb-1 aria-pressed:bg-gold/15"
          >
            <span className="relative grid h-11 w-full place-items-center before:absolute before:inset-x-0 before:top-1/2 before:h-px before:bg-gold/60">
              <span className="relative grid place-items-center">
                <DayBead day={d} />
              </span>
            </span>
            <span className={`text-sm tabular-nums ${d.status === "active" ? "font-semibold text-ember" : "text-soft"}`}>{d.day}</span>
          </button>
        ))}
      </div>
      <p className="mt-4 border-t border-line pt-4" aria-live="polite">
        <span className="font-medium">
          Day {day.day}, {formatDate(day.date, { weekday: "long", day: "numeric", month: "long" })}.
        </span>{" "}
        <span className="text-soft">
          {day.status === "upcoming"
            ? "Still to come."
            : `${STATUS_LABEL[day.status]}: ${num(day.count)} of ${num(day.target)} repetitions.`}
        </span>
      </p>
      <ul className="mt-4 flex flex-wrap gap-x-5 gap-y-2 text-sm text-soft">
        {(["completed", "active", "incomplete", "missed", "upcoming"] as const).map((status) => (
          <li key={status} className="flex items-center gap-2">
            <span className="grid h-6 w-7 scale-[0.65] place-items-center">
              <DayBead day={{ status, count: 2, target: 3 }} />
            </span>
            {STATUS_LABEL[status]}
          </li>
        ))}
      </ul>
    </div>
  );
}
