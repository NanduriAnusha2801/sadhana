"use client";

import { Plus, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { api } from "@/client/api";
import { usePractice, type SlokaView } from "@/client/practice";
import { addDays, formatDate, toDbDate } from "@/lib/dates";
import { num, plural } from "@/lib/format";
import { buildJourneyView, percent, type JourneyDay, type JourneyView } from "@/lib/journey";
import type { JourneyData, SlokaHistory } from "@/lib/types";
import { Confirm } from "./confirm";
import { Garland, STATUS_LABEL } from "./garland";
import { SlokaControls } from "./sloka-controls";
import { SlokaIcon } from "./sloka-icon";
import { SlokaMenu } from "./sloka-menu";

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

const full = { day: "numeric", month: "short", year: "numeric" } as const;
const range = (j: JourneyData, v: JourneyView) => `${formatDate(j.startDate, full)} to ${formatDate(j.archivedOn && j.archivedOn < v.endDate ? j.archivedOn : v.endDate, full)}`;

/** Where a sloka stands, in a few words. */
function standing(sloka: SlokaView | undefined) {
  if (!sloka) return "Archived";
  const { view, journey } = sloka;
  if (view.paused) return `Paused after day ${view.dayNumber}`;
  if (view.phase === "upcoming") return `Starts ${formatDate(journey.startDate)}`;
  if (view.phase === "finished") return "Completed";
  return `Day ${view.dayNumber} of ${journey.totalDays}`;
}

function EarlierJourneys({ journeys, name }: { journeys: JourneyData[]; name: string }) {
  const { today } = usePractice();
  const router = useRouter();
  const [deleting, setDeleting] = useState<JourneyData | null>(null);
  const [gone, setGone] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const shown = journeys.filter((j) => !gone.includes(j.id));

  async function remove() {
    setBusy(true);
    setError(null);
    try {
      await api(`/api/history/${deleting!.id}`, "DELETE");
      setGone([...gone, deleting!.id]);
      setDeleting(null);
      router.refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section>
      <h2 className="mb-3 text-3xl">Earlier journeys</h2>
      {!shown.length && <p className="text-soft">When you restart this sloka, the journey you leave is kept here with its full history.</p>}
      <div className="divide-y divide-line border-line [&:has(details)]:border-y">
        {shown.map((j) => {
          const v = buildJourneyView(j, today);
          return (
            <details key={j.id}>
              <summary className="flex min-h-16 items-center justify-between gap-4 py-3">
                <span>{range(j, v)}</span>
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
      <Confirm open={!!deleting} title="Delete this journey for good?" action="Delete journey" busy={busy} error={error} onConfirm={remove} onClose={() => setDeleting(null)}>
        <p>Every count recorded in this earlier journey of “{name}” will be erased. This can&apos;t be undone.</p>
      </Confirm>
    </section>
  );
}

/** Everything about one sloka: progress, calendar, history and controls. */
export function SlokaPage({ history }: { history: SlokaHistory }) {
  const sloka = usePractice().slokas.find((s) => s.id === history.id);
  const details = sloka ?? history;
  const last = history.earlier[0];
  // Deleted just now, and on the way to another page.
  const [deleted, setDeleted] = useState(false);
  if (deleted) return null;
  return (
    <div className="space-y-12">
      <header className="flex items-start gap-4">
        <span className="mt-1.5 grid w-11 shrink-0 place-items-center text-kumkum">
          <SlokaIcon name={details.icon} size={36} />
        </span>
        <div className="min-w-0">
          <h1 className="text-4xl break-words sm:text-5xl">{details.name}</h1>
          <p className="mt-1 text-lg text-soft">
            {standing(sloka)}
            {sloka && `, ${range(sloka.journey, sloka.view)}`}
          </p>
          {details.description && <p className="mt-3 max-w-prose text-lg">{details.description}</p>}
        </div>
      </header>
      {sloka && (
        <>
          <div className="flex flex-wrap gap-3">
            {sloka.view.today && !sloka.view.paused && (
              <Link href={`/practice/${sloka.id}`} className="btn btn-main">
                {sloka.view.today.status === "completed" ? "Open the mala" : "Continue chanting"}
              </Link>
            )}
            <Link href={`/slokas/${sloka.id}/edit`} className="btn btn-quiet">
              Edit sloka
            </Link>
          </div>
          <Stats view={sloka.view} totalDays={sloka.journey.totalDays} />
          <section>
            <h2 className="mb-4 text-3xl">Calendar</h2>
            <Heatmap days={sloka.view.days} />
            <p className="mt-3 text-sm text-soft">Colour deepens as a day nears its target. Dashed days were missed{sloka.journey.pauses.length ? ", and gaps are days you paused" : ""}.</p>
          </section>
          <section>
            <h2 className="mb-3 text-3xl">Day by day</h2>
            {sloka.view.phase === "upcoming" ? <p className="text-soft">Your first day will appear here once the journey begins.</p> : <DayTable days={sloka.view.days} />}
          </section>
        </>
      )}
      <EarlierJourneys journeys={history.earlier} name={details.name} />
      <SlokaControls id={history.id} name={details.name} sloka={sloka} from={sloka?.journey ?? last ?? null} onDeleted={() => setDeleted(true)} />
    </div>
  );
}

/** Every sloka, archived ones included. */
export function JourneyList({ history }: { history: SlokaHistory[] }) {
  const { slokas, today } = usePractice();
  const router = useRouter();
  const [deleted, setDeleted] = useState<string[]>([]);
  const active = slokas.map((s) => ({ sloka: s, earlier: history.find((h) => h.id === s.id)?.earlier ?? [] }));
  const archived = history.filter((h) => h.archived && !deleted.includes(h.id) && !slokas.some((s) => s.id === h.id));
  const total = (js: JourneyData[]) => js.reduce((sum, j) => sum + buildJourneyView(j, today).totalRepetitions, 0);
  const row = (d: { id: string; name: string; icon: string }, note: string, repetitions: number, isArchived = false) => (
    <li key={d.id} className="flex items-center gap-1">
      <Link href={`/slokas/${d.id}`} className="flex min-h-18 min-w-0 flex-1 items-center gap-4 rounded-lg py-3">
        <span className="grid w-9 shrink-0 place-items-center text-kumkum">
          <SlokaIcon name={d.icon} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block font-display text-xl break-words">{d.name}</span>
          <span className="text-soft">{note}</span>
        </span>
        <span className="shrink-0 text-right">
          <span className="block font-display text-xl tabular-nums">{num(repetitions)}</span>
          <span className="text-sm text-soft">repetitions</span>
        </span>
      </Link>
      <SlokaMenu
        id={d.id}
        name={d.name}
        archived={isArchived}
        onDeleted={() => {
          setDeleted((ids) => [...ids, d.id]);
          router.refresh();
        }}
      />
    </li>
  );
  return (
    <div className="space-y-12">
      <header className="flex flex-wrap items-end justify-between gap-5">
        <h1 className="text-4xl sm:text-5xl">Your journeys</h1>
        <Link href="/slokas/new" className="btn btn-quiet">
          <Plus size={19} aria-hidden /> Add new sloka
        </Link>
      </header>
      {active.length > 0 ? (
        <ul className="divide-y divide-line border-y border-line">{active.map(({ sloka: s, earlier }) => row(s, `${standing(s)}, ${plural(s.view.completedDays, "day")} completed`, s.view.totalRepetitions + total(earlier)))}</ul>
      ) : (
        <p className="text-lg text-soft">No sloka is in practice. Add one to begin.</p>
      )}
      {archived.length > 0 && (
        <section>
          <h2 className="mb-3 text-3xl">Archived</h2>
          <ul className="divide-y divide-line border-y border-line">{archived.map((h) => row(h, plural(h.earlier.length, "journey"), total(h.earlier), true))}</ul>
        </section>
      )}
    </div>
  );
}
