"use client";

import { motion } from "framer-motion";
import Link from "next/link";
import { usePractice } from "@/client/practice";
import { formatDate, formatMinute } from "@/lib/dates";
import { num, plural } from "@/lib/format";
import { percent } from "@/lib/journey";
import { Begin } from "./begin";
import { Counter } from "./counter";
import { Diya } from "./diya";
import { Garland } from "./garland";

export function Dashboard() {
  const { journey, view, upNext, reminders } = usePractice();
  if (!journey || !view) return <Begin />;
  const { today } = view;
  const done = today?.status === "completed";
  const pct = percent(view.progress);

  const reminderText = upNext
    ? `${upNext.tomorrow ? "Tomorrow, " : ""}${formatMinute(upNext.slot)}`
    : reminders.enabled
      ? "None left"
      : "Off";

  return (
    <div className="space-y-14">
      <div className="grid items-center gap-x-14 gap-y-8 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
        <header className="lg:col-start-2 lg:self-end">
          <h1 className="text-5xl leading-tight sm:text-6xl">
            {view.phase === "upcoming" ? "Beginning soon" : `Day ${view.dayNumber} of ${journey.totalDays}`}
          </h1>
          <p className="mt-1 text-xl text-soft">{journey.slokaName}</p>
        </header>

        <section aria-label="Today's chanting" className="mx-auto w-full max-w-[26rem] lg:row-span-2 lg:row-start-1 lg:max-w-none">
          {today ? (
            <Link href="/practice" aria-label={`${num(today.count)} of ${num(today.target)} repetitions today. Open the mala.`} className="block rounded-[3rem]">
              <Counter day={today} />
            </Link>
          ) : (
            <Diya className="mx-auto w-52" />
          )}
        </section>

        <div className="lg:self-start">
          {view.phase === "upcoming" && <p className="mb-6 text-lg">Your journey opens on {formatDate(journey.startDate, { weekday: "long", day: "numeric", month: "long" })}.</p>}
          {view.phase === "finished" && (
            <p className="mb-6 text-lg">
              Your {journey.totalDays}-day journey has ended with {plural(view.completedDays, "day")} completed and {num(view.totalRepetitions)} repetitions.
            </p>
          )}
          {view.phase === "finished" ? (
            <Link href="/settings#new-journey" className="btn btn-main w-full text-lg sm:w-auto">
              Start a new journey
            </Link>
          ) : done ? (
            <p className="flex items-center gap-3 text-xl">
              <Diya className="w-14 shrink-0" /> Today&apos;s Sadhana is complete.
            </p>
          ) : (
            today && (
              <Link href="/practice" className="btn btn-main min-h-14 w-full text-lg sm:w-auto sm:px-10">
                {today.count ? "Continue chanting" : "Begin today's chanting"}
              </Link>
            )
          )}

          <div className="mt-8">
            <div className="flex items-baseline justify-between">
              <span>Whole journey</span>
              <span className="font-display text-2xl">{pct}%</span>
            </div>
            <div role="progressbar" aria-label="Whole journey" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} className="mt-2 h-2 overflow-hidden rounded-full bg-[var(--track)]">
              <motion.div className="h-full origin-left rounded-full bg-kumkum" initial={false} animate={{ scaleX: Math.max(view.progress, 0.004) }} transition={{ type: "spring", stiffness: 90, damping: 20 }} />
            </div>
          </div>
          <dl className="mt-6 divide-y divide-line border-y border-line">
            {[
              ["Remaining today", today ? num(Math.max(0, today.target - today.count)) : "–"],
              ["Days completed", `${view.completedDays} of ${journey.totalDays}`],
              ["Current streak", plural(view.currentStreak, "day")],
            ].map(([label, value]) => (
              <div key={label} className="flex items-baseline justify-between py-3">
                <dt className="text-soft">{label}</dt>
                <dd className="font-display text-xl">{value}</dd>
              </div>
            ))}
            <div className="flex items-baseline justify-between py-3">
              <dt className="text-soft">Next reminder</dt>
              <dd className="font-display text-xl">
                <Link href="/reminders" className="underline decoration-gold underline-offset-4">
                  {reminderText}
                </Link>
              </dd>
            </div>
          </dl>
        </div>
      </div>

      <section aria-labelledby="days">
        <h2 id="days" className="mb-5 text-3xl">
          Your {journey.totalDays} days
        </h2>
        <Garland key={journey.id} days={view.days} selected={Math.max(1, view.dayNumber)} />
      </section>
    </div>
  );
}
