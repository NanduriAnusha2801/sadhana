"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { usePractice, type SlokaView } from "@/client/practice";
import { addDays, formatDate } from "@/lib/dates";
import { num, plural } from "@/lib/format";
import type { JourneyData } from "@/lib/types";
import { Confirm } from "./confirm";
import { Field, Section } from "./form";
import { PlanFields, usePlan } from "./plan-fields";

type Dialog = "pause" | "extend" | "reset-today" | "restart" | "archive" | "delete";

/** Pausing to deleting. Every action names, and reaches, this sloka alone. */
export function SlokaControls({ id, name, sloka, from }: { id: string; name: string; sloka?: SlokaView; from: JourneyData | null }) {
  const { mutate, today } = usePractice();
  const router = useRouter();
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [days, setDays] = useState("7");
  const [erase, setErase] = useState(false);
  const plan = usePlan(from, today);
  const view = sloka?.view;
  const count = view?.today?.count ?? 0;

  const show = (next: Dialog) => {
    setError(null);
    setMessage(null);
    setErase(false);
    setDialog(next);
  };

  async function act(body: { action: string } & Record<string, unknown>, done: string) {
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      await mutate(`/api/slokas/${id}/actions`, "POST", body);
      setDialog(null);
      setMessage(done);
      router.refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    setBusy(true);
    setError(null);
    try {
      await mutate(`/api/slokas/${id}`, "DELETE", { confirm: true });
      router.replace("/journey");
      router.refresh();
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }

  const more = Number(days);
  const validDays = Number.isInteger(more) && more >= 1 && more <= 365;
  const close = () => setDialog(null);
  const shared = { busy, error, onClose: close };
  const button = "btn btn-quiet justify-start sm:justify-center";

  return (
    <Section title="Manage" id="manage">
      <div className="grid gap-3 sm:flex sm:flex-wrap">
        {sloka && view && (
          <>
            {view.paused ? (
              <button className={button} disabled={busy} onClick={() => act({ action: "resume" }, "Resumed. Today is a practice day again.")}>
                Resume
              </button>
            ) : (
              view.phase !== "finished" && (
                <button className={button} onClick={() => show("pause")}>
                  Pause
                </button>
              )
            )}
            <button className={button} onClick={() => show("extend")}>
              Extend
            </button>
            <button className={button} disabled={!count} onClick={() => show("reset-today")}>
              Reset today&apos;s count
            </button>
          </>
        )}
        <button className={button} onClick={() => show("restart")}>
          {sloka ? "Restart journey" : "Begin again"}
        </button>
        {sloka && (
          <button className={button} onClick={() => show("archive")}>
            Archive
          </button>
        )}
        <button className="btn btn-danger justify-start sm:justify-center" onClick={() => show("delete")}>
          Delete
        </button>
      </div>
      <p role="status" className="font-medium text-kumkum empty:hidden">
        {message}
      </p>
      {error && !dialog && (
        <p role="alert" className="text-danger">
          {error}
        </p>
      )}

      <Confirm {...shared} open={dialog === "pause"} tone="main" title={`Pause ${name}?`} action="Pause" onConfirm={() => act({ action: "pause" }, "Paused.")}>
        <p>Its reminders stop, and days you rest are passed over instead of being missed, so the end date moves out. Counting stops until you resume. Your other slokas carry on.</p>
      </Confirm>
      <Confirm {...shared} open={dialog === "extend"} busy={busy || !validDays} tone="main" title={`Extend ${name}`} action="Extend" onConfirm={() => act({ action: "extend", days: more }, `Extended by ${plural(more, "day")}.`)}>
        <Field label="Days to add">{(p) => <input {...p} type="number" inputMode="numeric" min={1} max={365} className="field text-ink" value={days} onChange={(e) => setDays(e.target.value)} />}</Field>
        {view && validDays && (
          <p>
            {view.endDate < today && view.phase === "finished"
              ? `The journey continues from today, until ${formatDate(addDays(today, more - 1), { day: "numeric", month: "long" })}. Days since it ended aren't counted as missed.`
              : `It will last ${plural(sloka!.journey.totalDays + more, "day")}, until ${formatDate(addDays(view.endDate, more), { day: "numeric", month: "long" })}.`}
          </p>
        )}
      </Confirm>
      <Confirm {...shared} open={dialog === "reset-today"} title="Reset today's count?" action="Reset today" onConfirm={() => act({ action: "reset-today" }, "Today's count is back to zero.")}>
        <p>
          Today&apos;s {num(count)} repetitions of {name} will go back to zero. This can&apos;t be undone. Its other days, and your other slokas, aren&apos;t affected.
        </p>
      </Confirm>
      <Confirm
        {...shared}
        open={dialog === "restart"}
        tone={erase ? "danger" : "main"}
        title={sloka ? `Restart ${name}?` : `Begin ${name} again?`}
        action={erase ? "Delete and restart" : sloka ? "Restart journey" : "Begin again"}
        onConfirm={() => {
          const input = plan.read();
          if (input) void act({ action: "restart", plan: input, previous: erase ? "delete" : "archive" }, "A new journey has begun.");
        }}
      >
        <p>{view ? `You'll start again from day 1. The current journey (${num(view.totalRepetitions)} repetitions, ${plural(view.completedDays, "day")} completed) ${erase ? "will be erased for good." : "will be kept under Earlier journeys."}` : "It starts from day 1. Its earlier journeys stay as they are."}</p>
        <div className="text-ink">
          <PlanFields plan={plan} />
        </div>
        {sloka && (
          <label className="flex min-h-11 items-center gap-3 text-ink">
            <input type="checkbox" className="size-5 accent-[var(--danger)]" checked={erase} onChange={(e) => setErase(e.target.checked)} />
            Delete the current journey instead of keeping it
          </label>
        )}
      </Confirm>
      <Confirm {...shared} open={dialog === "archive"} tone="main" title={`Archive ${name}?`} action="Archive" onConfirm={() => act({ action: "archive" }, "Archived.")}>
        <p>It leaves today&apos;s practices and stops reminding you. Its full history stays here, and you can begin it again whenever you like.</p>
      </Confirm>
      <Confirm {...shared} open={dialog === "delete"} title={`Delete ${name} for good?`} action="Delete sloka" onConfirm={remove}>
        <p>Every journey and count of this sloka will be erased, along with its reminders. This can&apos;t be undone. Your other slokas aren&apos;t affected.</p>
        {sloka && <p>To stop practising it but keep the history, archive it instead.</p>}
      </Confirm>
    </Section>
  );
}
