"use client";

import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { Maximize2, Minimize2, Pause, Play, Undo2 } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState, type KeyboardEvent, type MouseEvent } from "react";
import { beadSound, haptic } from "@/client/feel";
import { usePractice } from "@/client/practice";
import { formatDate } from "@/lib/dates";
import { MALA_BEADS, TAP_GUARD_MS } from "@/lib/defaults";
import { num, plural } from "@/lib/format";
import { Begin } from "./begin";
import { Completion } from "./completion";
import { Counter } from "./counter";
import { Diya } from "./diya";
import { SCRIPT_LANG } from "./journey-form";

/** Holding Enter on a button repeats its click; only the first should count. */
const ignoreHeldKey = (e: KeyboardEvent) => e.repeat && e.preventDefault();

export function Chant() {
  const { journey, view, preferences, paused, setPaused, count, undo, canUndo } = usePractice();
  const [focus, setFocus] = useState(false);
  const [pressed, setPressed] = useState(false);
  const [celebrate, setCelebrate] = useState(false);
  const lastTap = useRef(-Infinity);
  const still = useReducedMotion();
  const today = view?.today;
  const complete = today?.status === "completed";
  const locked = paused || (complete && !journey?.allowExtra);

  useEffect(() => {
    if (!focus) return;
    const exit = (e: globalThis.KeyboardEvent) => e.key === "Escape" && setFocus(false);
    window.addEventListener("keydown", exit);
    const scroll = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", exit);
      document.body.style.overflow = scroll;
    };
  }, [focus]);

  if (!journey || !view) return <Begin />;

  function tap(e: MouseEvent, amount = 1) {
    if (e.timeStamp - lastTap.current < TAP_GUARD_MS) return;
    lastTap.current = e.timeStamp;
    const wasComplete = complete;
    if (!today || !count(amount)) return;
    if (preferences.soundEnabled) beadSound();
    const next = today.count + amount;
    const finished = !wasComplete && next >= today.target;
    if (preferences.vibrationEnabled) haptic(finished ? [30, 60, 30, 60, 80] : Math.floor(next / MALA_BEADS) > Math.floor(today.count / MALA_BEADS) ? [16, 50, 16] : 12);
    if (finished) setCelebrate(true);
  }

  if (!today)
    return (
      <div className="mx-auto max-w-md pt-10 text-center">
        <Diya className="mx-auto w-40" />
        <h1 className="mt-4 text-4xl">{view.phase === "upcoming" ? "Not begun yet" : "This journey has ended"}</h1>
        <p className="mt-3 mb-8 text-lg text-soft">
          {view.phase === "upcoming"
            ? `Counting opens on ${formatDate(journey.startDate, { weekday: "long", day: "numeric", month: "long" })}.`
            : `You completed ${view.completedDays} of ${journey.totalDays} days, ${num(view.totalRepetitions)} repetitions in all.`}
        </p>
        <Link href={view.phase === "upcoming" ? "/settings" : "/settings#new-journey"} className="btn btn-main">
          {view.phase === "upcoming" ? "Change the start date" : "Start a new journey"}
        </Link>
      </div>
    );

  const malas = Math.floor(today.count / MALA_BEADS);
  return (
    <>
      <div className={focus ? "fixed inset-0 z-30 flex flex-col items-center justify-center overflow-hidden bg-ground pt-[env(safe-area-inset-top)] pr-[max(1rem,env(safe-area-inset-right))] pb-[env(safe-area-inset-bottom)] pl-[max(1rem,env(safe-area-inset-left))] short:flex-row short:gap-6" : "mx-auto flex max-w-xl flex-col items-center"}>
        {!focus && (
          <header className="text-center">
            <h1 className="text-3xl sm:text-4xl">{journey.slokaName}</h1>
            <p className="mt-1 text-lg text-soft">
              Day {today.day} of {journey.totalDays}
            </p>
          </header>
        )}

        <motion.button
          type="button"
          aria-label="Count one repetition on the mala"
          aria-disabled={locked}
          onClick={tap}
          onKeyDown={ignoreHeldKey}
          onPointerDown={() => !locked && setPressed(true)}
          onPointerUp={() => setPressed(false)}
          onPointerCancel={() => setPressed(false)}
          onPointerLeave={() => setPressed(false)}
          onContextMenu={(e) => e.preventDefault()}
          animate={{ opacity: paused ? 0.45 : 1 }}
          transition={{ duration: still ? 0 : 0.25 }}
          className={`w-full rounded-[3rem] [-webkit-touch-callout:none] ${focus ? "max-w-[min(38rem,calc(100dvh-13rem))] short:max-w-[calc(100dvh-2.5rem)]" : "mt-2 max-w-[clamp(13rem,calc(100dvh-24rem),30rem)]"}`}
        >
          <Counter day={today} pressed={pressed} />
        </motion.button>

        <div className="flex w-full flex-col items-center short:max-w-md">
        <p className="sr-only" role="status">
          {today.count > 0 && today.count % MALA_BEADS === 0 ? `${plural(malas, "mala")} completed` : ""}
        </p>
        <p className="mt-1 text-soft">{malas ? `${plural(malas, "mala")} and ${plural(today.count % MALA_BEADS, "bead")}` : `One mala is ${MALA_BEADS} beads`}</p>

        <div className="mt-4 flex w-full max-w-md items-center justify-center gap-4">
          <button type="button" aria-label="Undo last count" disabled={!canUndo} onClick={() => undo() && preferences.vibrationEnabled && haptic(8)} className="btn btn-quiet size-14 shrink-0 px-0">
            <Undo2 size={22} aria-hidden />
          </button>
          {complete && !journey.allowExtra ? (
            <p className="flex-1 text-center font-display text-xl">Today&apos;s Sadhana is complete.</p>
          ) : paused ? (
            <button type="button" onClick={() => setPaused(false)} className="btn btn-main min-h-18 flex-1 text-xl">
              <Play size={22} aria-hidden /> Resume
            </button>
          ) : (
            <button type="button" onClick={tap} onKeyDown={ignoreHeldKey} className="btn btn-main min-h-18 flex-1 text-xl">
              Count +1
            </button>
          )}
          <button type="button" aria-label={focus ? "Leave focus mode" : "Focus mode"} onClick={() => setFocus(!focus)} className="btn btn-quiet size-14 shrink-0 px-0">
            {focus ? <Minimize2 size={21} aria-hidden /> : <Maximize2 size={21} aria-hidden />}
          </button>
        </div>

        </div>

        {!focus && (
          <>
            {preferences.quickAddEnabled && !locked && (
              <div role="group" aria-label="Add several at once" className="mt-5 flex flex-wrap justify-center gap-2.5">
                {preferences.quickAddAmounts.map((n) => (
                  <button key={n} type="button" onClick={(e) => tap(e, n)} onKeyDown={ignoreHeldKey} className="btn btn-quiet px-5">
                    +{n}
                  </button>
                ))}
              </div>
            )}
            {!locked && (
              <button type="button" onClick={() => setPaused(true)} className="btn mt-3 text-soft hover:text-ink">
                <Pause size={19} aria-hidden /> Pause practice
              </button>
            )}
            {paused && <p className="mt-4 text-soft">Paused. Taps won&apos;t count until you resume.</p>}
            {journey.slokaText && (
              <p lang={SCRIPT_LANG[journey.slokaScript]} className="mt-8 w-full border-t border-line pt-7 text-center font-display text-2xl leading-loose whitespace-pre-line">
                {journey.slokaText}
              </p>
            )}
          </>
        )}
      </div>
      <AnimatePresence>
        {celebrate && complete && <Completion today={today} total={view.totalRepetitions} finished={view.phase === "finished"} totalDays={journey.totalDays} onClose={() => setCelebrate(false)} />}
      </AnimatePresence>
    </>
  );
}
