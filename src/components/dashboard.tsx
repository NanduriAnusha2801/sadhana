"use client";

import { motion } from "framer-motion";
import { Plus } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { usePractice, type SlokaView } from "@/client/practice";
import { formatDate, formatMinute } from "@/lib/dates";
import { num, plural } from "@/lib/format";
import { percent, type JourneyDay } from "@/lib/journey";
import { Begin } from "./begin";
import { Counter } from "./counter";
import { Diya } from "./diya";
import { DayBead, Garland } from "./garland";
import { SlokaIcon } from "./sloka-icon";
import { SlokaMenu } from "./sloka-menu";

const longDate = { weekday: "long", day: "numeric", month: "long" } as const;

/** When this sloka will next remind, in words. */
export function reminderText({ upNext, reminders, view, journey }: SlokaView) {
  if (!reminders.enabled) return "Off";
  if (view.paused) return "Resting";
  if (upNext) return `${upNext.tomorrow ? "Tomorrow, " : ""}${formatMinute(upNext.slot)}`;
  return view.phase === "upcoming" ? `From ${formatDate(journey.startDate)}` : "None left";
}

const isDone = (s: SlokaView) => s.view.today?.status === "completed";

const AddSloka = ({ quiet }: { quiet?: boolean }) => (
  <Link href="/slokas/new" className={`btn ${quiet ? "btn-quiet" : "btn-main"} shrink-0`}>
    <Plus size={19} aria-hidden /> Add new sloka
  </Link>
);

export function ResumeButton({ sloka, className = "btn-quiet" }: { sloka: SlokaView; className?: string }) {
  const { mutate } = usePractice();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <span className="inline-flex flex-col items-center gap-1">
      <button
        className={`btn ${className}`}
        disabled={busy}
        aria-label={`Resume ${sloka.name}`}
        onClick={async () => {
          setBusy(true);
          setError(null);
          try {
            await mutate(`/api/slokas/${sloka.id}/actions`, "POST", { action: "resume" });
          } catch (e) {
            setError((e as Error).message);
          }
          setBusy(false);
        }}
      >
        Resume
      </button>
      {error && (
        <span role="alert" className="text-sm text-danger">
          {error}
        </span>
      )}
    </span>
  );
}

export function Dashboard() {
  const { slokas } = usePractice();
  if (!slokas.length) return <Begin />;
  return slokas.length === 1 ? <OneSloka sloka={slokas[0]} /> : <TodaysSadhanas slokas={slokas} />;
}

/** A sloka's symbol inside a ring of today's progress. */
function Ring({ day, icon }: { day: JourneyDay; icon: string }) {
  const fraction = Math.min(1, day.count / day.target);
  const c = { cx: 50, cy: 50, r: 45, fill: "none", strokeWidth: 6 };
  return (
    <span className="relative grid size-18 shrink-0 place-items-center text-kumkum">
      <svg viewBox="0 0 100 100" className="absolute inset-0" aria-hidden>
        <circle {...c} stroke="var(--track)" />
        <motion.circle {...c} stroke="var(--saffron)" strokeLinecap="round" transform="rotate(-90 50 50)" initial={false} animate={{ pathLength: fraction, opacity: fraction > 0 ? 1 : 0 }} transition={{ type: "spring", stiffness: 120, damping: 22 }} />
      </svg>
      <SlokaIcon name={icon} size={30} />
    </span>
  );
}

/** The latest week of this journey, today at the end. */
function Week({ sloka }: { sloka: SlokaView }) {
  const { days, dayNumber } = sloka.view;
  const week = days.slice(Math.max(0, dayNumber - 7), dayNumber);
  const done = week.filter((d) => d.status === "completed").length;
  return (
    <span role="img" aria-label={`${done} of the last ${plural(week.length, "day")} completed`} className="flex items-center">
      {week.map((d) => (
        <span key={d.day} className="-mx-0.5 grid size-7 scale-[0.6] place-items-center">
          <DayBead day={d} />
        </span>
      ))}
    </span>
  );
}

function SlokaCard({ sloka, day }: { sloka: SlokaView; day: JourneyDay }) {
  const { view, journey } = sloka;
  const done = day.status === "completed";
  const left = day.target - day.count;
  return (
    <article data-testid="sloka-card" aria-labelledby={`card-${sloka.id}`} className={`flex flex-col gap-5 rounded-2xl border border-line p-5 ${done ? "bg-gold/10" : "bg-paper"}`}>
      <div className="flex items-start gap-2">
      <Link href={`/slokas/${sloka.id}`} className="flex min-w-0 flex-1 items-center gap-4 rounded-xl">
        <Ring day={day} icon={sloka.icon} />
        <span className="min-w-0">
          <h3 id={`card-${sloka.id}`} className="text-2xl leading-tight break-words">
            {sloka.name}
          </h3>
          <span className="text-soft">
            Day {view.dayNumber} of {journey.totalDays}
          </span>
        </span>
      </Link>
      <SlokaMenu id={sloka.id} name={sloka.name} className="-mt-1.5 -mr-2" />
      </div>
      <div>
        <p className="flex flex-wrap items-baseline justify-between gap-x-4">
          <span>
            <span className="font-display text-3xl tabular-nums">{num(day.count)}</span> <span className="text-soft">of {num(day.target)}</span>
          </span>
          <span className={done ? "font-medium text-kumkum" : "text-soft"}>{done ? "Complete for today" : `${num(left)} left`}</span>
        </p>
        <div role="progressbar" aria-label={`${sloka.name} today`} aria-valuenow={percent(Math.min(1, day.count / day.target))} aria-valuemin={0} aria-valuemax={100} className="mt-2 h-1.5 overflow-hidden rounded-full bg-[var(--track)]">
          <div className="h-full origin-left rounded-full bg-saffron transition-transform duration-300" style={{ transform: `scaleX(${Math.min(1, day.count / day.target)})` }} />
        </div>
      </div>
      <div className="mt-auto flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
        <Week sloka={sloka} />
        <span className="text-soft">
          Next reminder: <span className="text-ink">{reminderText(sloka)}</span>
        </span>
      </div>
      <Link href={`/practice/${sloka.id}`} aria-label={`${done ? "Open the mala for" : "Continue chanting"} ${sloka.name}`} className={`btn min-h-13 text-lg ${done ? "btn-quiet" : "btn-main"}`}>
        {done ? "Open the mala" : "Continue chanting"}
      </Link>
    </article>
  );
}

function Rows({ title, slokas, note, action }: { title: string; slokas: SlokaView[]; note: (s: SlokaView) => string; action?: (s: SlokaView) => React.ReactNode }) {
  if (!slokas.length) return null;
  return (
    <section>
      <h2 className="mb-3 text-3xl">{title}</h2>
      <ul className="divide-y divide-line border-y border-line">
        {slokas.map((s) => (
          <li key={s.id} className="flex items-center gap-4 py-2">
            <Link href={`/slokas/${s.id}`} className="flex min-h-14 min-w-0 flex-1 items-center gap-4 rounded-lg">
              <span className="grid w-9 shrink-0 place-items-center text-kumkum">
                <SlokaIcon name={s.icon} />
              </span>
              <span className="min-w-0">
                <span className="block font-display text-xl break-words">{s.name}</span>
                <span className="text-soft">{note(s)}</span>
              </span>
            </Link>
            {action?.(s)}
            <SlokaMenu id={s.id} name={s.name} />
          </li>
        ))}
      </ul>
    </section>
  );
}

function TodaysSadhanas({ slokas }: { slokas: SlokaView[] }) {
  const { today } = usePractice();
  const paused = slokas.filter((s) => s.view.paused);
  const running = slokas.filter((s) => !s.view.paused);
  const todays = running.filter((s) => s.view.today);
  const ordered = [...todays.filter((s) => !isDone(s)), ...todays.filter(isDone)];
  const done = todays.filter(isDone).length;
  const upcoming = running.filter((s) => s.view.phase === "upcoming").sort((a, b) => a.journey.startDate.localeCompare(b.journey.startDate));
  const finished = running.filter((s) => s.view.phase === "finished" && !s.view.today).sort((a, b) => b.view.endDate.localeCompare(a.view.endDate));

  return (
    <div className="space-y-12">
      <header className="flex flex-wrap items-end justify-between gap-x-6 gap-y-5">
        <div>
          <h1 className="text-4xl sm:text-5xl">Today&apos;s Sadhanas</h1>
          <p className="mt-1 text-lg text-soft">{formatDate(today, longDate)}</p>
        </div>
        <AddSloka quiet />
      </header>

      {todays.length > 0 ? (
        <section aria-label="Today">
          <div className="mb-6 flex flex-wrap items-center gap-x-4 gap-y-2 text-lg">
            {done === todays.length && <Diya className="w-12 shrink-0" />}
            <p data-testid="summary">{done === todays.length ? `All ${todays.length === 1 ? "of today's practice is" : `${todays.length} of today's practices are`} complete.` : `${done} of ${plural(todays.length, "practice")} complete today`}</p>
            {todays.length > 1 && (
              <span aria-hidden className="flex">
                {ordered.map((s) => (
                  <span key={s.id} className="grid size-9 scale-75 place-items-center">
                    <DayBead day={s.view.today!} />
                  </span>
                ))}
              </span>
            )}
          </div>
          <div className="grid gap-5 md:grid-cols-2">
            {ordered.map((s) => (
              <SlokaCard key={s.id} sloka={s} day={s.view.today!} />
            ))}
          </div>
        </section>
      ) : (
        <p className="text-lg text-soft">Nothing to chant today.</p>
      )}

      <Rows title="Beginning soon" slokas={upcoming} note={(s) => `Starts ${formatDate(s.journey.startDate, longDate)}. ${plural(s.journey.totalDays, "day")}, ${num(s.journey.dailyTarget)} a day.`} />
      <Rows title="Paused" slokas={paused} note={(s) => `Resting after day ${s.view.dayNumber} of ${s.journey.totalDays}`} action={(s) => <ResumeButton sloka={s} />} />
      <Rows
        title="Recently completed"
        slokas={finished}
        note={(s) => `Ended ${formatDate(s.view.endDate)}. ${s.view.completedDays} of ${plural(s.journey.totalDays, "day")} completed, ${num(s.view.totalRepetitions)} repetitions.`}
      />
    </div>
  );
}

/** With a single sloka, its mala takes the page. */
function OneSloka({ sloka }: { sloka: SlokaView }) {
  const { journey, view } = sloka;
  const { today } = view;
  const done = isDone(sloka);
  const pct = percent(view.progress);
  const chantHref = `/practice/${sloka.id}`;
  const over = view.phase === "finished";

  return (
    <div className="space-y-14">
      <div className="grid items-center gap-x-14 gap-y-8 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
        <header className="lg:col-start-2 lg:self-end">
          <h1 className="text-5xl leading-tight sm:text-6xl">{view.phase === "upcoming" ? "Beginning soon" : `Day ${view.dayNumber} of ${journey.totalDays}`}</h1>
          <div className="mt-1 flex items-center gap-1 text-xl text-soft">
            <Link href={`/slokas/${sloka.id}`} className="min-w-0 break-words underline decoration-gold/60 underline-offset-4">
              {sloka.name}
            </Link>
            <SlokaMenu id={sloka.id} name={sloka.name} className="text-base" />
          </div>
        </header>

        <section aria-label="Today's chanting" className="mx-auto w-full max-w-[26rem] lg:row-span-2 lg:row-start-1 lg:max-w-none">
          {today && !view.paused ? (
            <Link href={chantHref} aria-label={`${num(today.count)} of ${num(today.target)} repetitions today. Open the mala.`} className="block rounded-[3rem]">
              <Counter day={today} />
            </Link>
          ) : (
            <Diya className="mx-auto w-52" />
          )}
        </section>

        <div className="lg:self-start">
          {view.phase === "upcoming" && <p className="mb-6 text-lg">Your journey opens on {formatDate(journey.startDate, longDate)}.</p>}
          {over && (
            <p className="mb-6 text-lg">
              Your {journey.totalDays}-day journey has ended with {plural(view.completedDays, "day")} completed and {num(view.totalRepetitions)} repetitions.
            </p>
          )}
          {view.paused ? (
            <div className="space-y-4">
              <p className="text-lg">Paused. The days you rest aren&apos;t counted as missed.</p>
              <ResumeButton sloka={sloka} className="btn-main min-h-14 px-10 text-lg" />
            </div>
          ) : over ? (
            <Link href={`/slokas/${sloka.id}#manage`} className="btn btn-main w-full text-lg sm:w-auto">
              Extend or begin again
            </Link>
          ) : done ? (
            <p className="flex items-center gap-3 text-xl">
              <Diya className="w-14 shrink-0" /> Today&apos;s Sadhana is complete.
            </p>
          ) : (
            today && (
              <Link href={chantHref} className="btn btn-main min-h-14 w-full text-lg sm:w-auto sm:px-10">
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
                  {reminderText(sloka)}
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
      <section className="flex flex-wrap items-center justify-between gap-4 border-t border-line pt-8">
        <p className="max-w-prose text-soft">Practising another sloka too? Give it its own mala, target and reminders.</p>
        <AddSloka quiet />
      </section>
    </div>
  );
}
