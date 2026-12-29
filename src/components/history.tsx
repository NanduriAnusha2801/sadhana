"use client";

import { Trash2 } from "lucide-react";
import { useState } from "react";
import { api } from "@/client/api";
import { usePractice } from "@/client/practice";
import { addDays, formatDate, toDbDate } from "@/lib/dates";
import { num, plural } from "@/lib/format";
import { buildJourneyView, percent, type JourneyDay, type JourneyView } from "@/lib/journey";
import type { JourneyData } from "@/lib/types";
import { Begin } from "./begin";
import { Confirm } from "./confirm";
import { Garland, STATUS_LABEL } from "./garland";

function Stats({ view, totalDays }: { view: JourneyView; totalDays: number }) {
  const items = [
    ["Total repetitions", num(view.totalRepetitions)],
    ["Of the whole journey", `${percent(view.progress)}%`],
    ["Days completed", `${view.completedDays} of ${totalDays}`],
    ["Current streak", plural(view.currentStreak, "day")],
    ["Longest streak", plural(view.longestStreak, "day")],
    ["Incomplete or missed", `${view.incompleteDays} and ${view.missedDays}`],
  ];
  return (
    <dl className="grid grid-cols-2 gap-x-8 gap-y-5 sm:grid-cols-3">
      {items.map(([label, value]) => (
        <div key={label} className="flex flex-col-reverse">
          <dt className="text-soft">{label}</dt>
          <dd className="font-display text-3xl">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** Weeks as rows; colour deepens with the share of the target chanted. */
function Heatmap({ days }: { days: JourneyDay[] }) {
  const lead = (toDbDate(days[0].date).getUTCDay() + 6) % 7; // Monday first
  const byDate = new Map(days.map((d) => [d.date, d]));
  const weeks = Math.ceil((lead + days.length) / 7);
  const first = addDays(days[0].date, -lead);
  return (
    <table className="w-full table-fixed border-separate border-spacing-1 text-center sm:border-spacing-1.5">
      <caption className="sr-only">Repetitions for each day of the journey</caption>
      <thead>
        <tr>
          {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => (
            <th key={d} scope="col" className="pb-1 text-sm font-normal text-soft">
              {d}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {Array.from({ length: weeks }, (_, w) => (
          <tr key={w}>
            {Array.from({ length: 7 }, (_, i) => {
              const date = addDays(first, w * 7 + i);
              const d = byDate.get(date);
              if (!d) return <td key={i} />;
              const share = Math.min(1, d.count / d.target);
              const full = d.status === "completed";
              return (
                <td
                  key={i}
                  title={`Day ${d.day}: ${STATUS_LABEL[d.status]}, ${num(d.count)} of ${num(d.target)}`}
                  className={`h-15 rounded-lg p-1 leading-tight sm:h-17 ${full ? "bg-kumkum text-on-kumkum" : ""} ${d.status === "missed" ? "border border-dashed border-soft/50" : ""} ${d.status === "active" ? "ring-2 ring-saffron" : ""} ${d.status === "upcoming" ? "text-soft" : ""}`}
                  style={full || d.status === "missed" ? undefined : { background: `color-mix(in oklab, var(--saffron) ${d.count ? 10 + share * 35 : 0}%, var(--paper))` }}
                >
                  <span className="block text-xs opacity-80">{date.endsWith("-01") || d.day === 1 ? formatDate(date) : Number(date.slice(8))}</span>
                  {d.status !== "upcoming" && <span className="block text-sm font-medium tabular-nums sm:text-base">{num(d.count)}</span>}
                  <span className="sr-only">{STATUS_LABEL[d.status]}</span>
                </td>
              );
            })}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function DayTable({ days }: { days: JourneyDay[] }) {
  return (
    <table className="w-full text-left">
      <thead className="text-soft">
        <tr className="border-b border-line">
          {["Day", "Date", "Repetitions", "Status"].map((h, i) => (
            <th key={h} scope="col" className={`py-2 font-normal ${i === 2 ? "pr-6 text-right" : ""}`}>
              {h}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {days
          .filter((d) => d.status !== "upcoming")
          .reverse()
          .map((d) => (
            <tr key={d.day} className="border-b border-line/60">
              <td className="py-3 tabular-nums">{d.day}</td>
              <td>{formatDate(d.date)}</td>
              <td className="pr-6 text-right tabular-nums">
                {num(d.count)} <span className="text-soft max-sm:sr-only">of {num(d.target)}</span>
              </td>
              <td className={d.status === "completed" ? "text-kumkum" : d.status === "active" ? "text-ember" : "text-soft"}>
                {d.status === "active" ? "In progress" : STATUS_LABEL[d.status]}
              </td>
            </tr>
          ))}
      </tbody>
    </table>
  );
}

export function History({ archived: initial }: { archived: JourneyData[] }) {
  const { journey, view, today } = usePractice();
  const [archived, setArchived] = useState(initial);
  const [deleting, setDeleting] = useState<JourneyData | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function remove() {
    setBusy(true);
    setError(null);
    try {
      setArchived((await api<{ archived: JourneyData[] }>(`/api/history/${deleting!.id}`, "DELETE")).archived);
      setDeleting(null);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  if (!journey || !view) return <Begin />;
  const range = (j: JourneyData, v: JourneyView) => `${formatDate(j.startDate, { day: "numeric", month: "short", year: "numeric" })} to ${formatDate(j.archivedOn && j.archivedOn < v.endDate ? j.archivedOn : v.endDate, { day: "numeric", month: "short", year: "numeric" })}`;

  return (
    <div className="space-y-12">
      <header>
        <h1 className="text-4xl sm:text-5xl">{journey.slokaName}</h1>
        <p className="mt-1 text-lg text-soft">{range(journey, view)}</p>
      </header>
      <Stats view={view} totalDays={journey.totalDays} />
      <section>
        <h2 className="mb-4 text-3xl">Calendar</h2>
        <Heatmap days={view.days} />
        <p className="mt-3 text-sm text-soft">Colour deepens as a day nears its target. Dashed days were missed.</p>
      </section>
      <section>
        <h2 className="mb-3 text-3xl">Day by day</h2>
        {view.phase === "upcoming" ? <p className="text-soft">Your first day will appear here once the journey begins.</p> : <DayTable days={view.days} />}
      </section>
      <section>
        <h2 className="mb-3 text-3xl">Earlier journeys</h2>
        {!archived.length && <p className="text-soft">When you start a new journey, this one is kept here with its full history.</p>}
        <div className="divide-y divide-line border-line [&:has(details)]:border-y">
          {archived.map((j) => {
            const v = buildJourneyView(j, today);
            return (
              <details key={j.id} className="group">
                <summary className="flex min-h-16 items-center justify-between gap-4 py-3">
                  <span>
                    <span className="block font-display text-xl">{j.slokaName}</span>
                    <span className="text-soft">{range(j, v)}</span>
                  </span>
                  <span className="text-right">
                    <span className="block">{num(v.totalRepetitions)}</span>
                    <span className="text-soft">
                      {v.completedDays} of {plural(j.totalDays, "day")}
                    </span>
                  </span>
                </summary>
                <div className="space-y-8 pt-4 pb-8">
                  <Stats view={v} totalDays={j.totalDays} />
                  <Garland days={v.days} />
                  <button
                    className="btn btn-danger"
                    onClick={() => {
                      setError(null);
                      setDeleting(j);
                    }}
                  >
                    <Trash2 size={18} aria-hidden /> Delete this journey
                  </button>
                </div>
              </details>
            );
          })}
        </div>
      </section>
      <Confirm open={!!deleting} title="Delete this journey for good?" action="Delete journey" busy={busy} error={error} onConfirm={remove} onClose={() => setDeleting(null)}>
        <p>Every count recorded in “{deleting?.slokaName}” will be erased. This can&apos;t be undone.</p>
      </Confirm>
    </div>
  );
}
