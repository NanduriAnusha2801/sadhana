"use client";

import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { Check, Maximize2, Minimize2, Pause, Play, Undo2 } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, type KeyboardEvent, type MouseEvent } from "react";
import { beadSound, haptic } from "@/client/feel";
import { useFlag } from "@/client/flag";
import { usePractice, type SlokaView } from "@/client/practice";
import { formatDate } from "@/lib/dates";
import { MALA_BEADS, TAP_GUARD_MS } from "@/lib/defaults";
import { num, plural } from "@/lib/format";
import { Begin } from "./begin";
import { Completion } from "./completion";
import { Counter } from "./counter";
import { ResumeButton } from "./dashboard";
import { Diya } from "./diya";
import { SCRIPT_LANG } from "./sloka-form";
import { SlokaIcon } from "./sloka-icon";

/** After switching slokas, a tap already on its way must not count here. */
const SWITCH_GUARD_MS = 400;

const chantable = (s: SlokaView) => s.view.today !== null && !s.view.paused;

/** Changes the address without a request, so switching works offline. */
const open = (id: string) => window.history.replaceState(null, "", `/practice/${id}`);

/** The mala named in the address, the only one there is, or a choice. */
export function Practice() {
  const { slokas } = usePractice();
  const id = usePathname().split("/")[2];
  if (!slokas.length) return <Begin />;
  const chosen = id ? slokas.find((s) => s.id === id) : slokas.length === 1 ? slokas[0] : undefined;
  // Keyed, so nothing of one mala carries over to the next.
  if (chosen) return <Chant key={chosen.id} sloka={chosen} />;
  const ready = slokas.filter(chantable);
  return (
    <div className="mx-auto max-w-xl">
      <h1 className="text-4xl sm:text-5xl">{id ? "That sloka isn't here" : ready.length ? "Which will you chant?" : "Nothing to chant today"}</h1>
      {id && <p className="mt-2 text-lg text-soft">It may have been archived or deleted.</p>}
      <ul className="mt-8 divide-y divide-line border-y border-line">
        {ready.map((s) => (
          <li key={s.id}>
            <button onClick={() => open(s.id)} className="flex min-h-18 w-full items-center gap-4 rounded-lg py-2 text-left">
              <span className="grid w-9 shrink-0 place-items-center text-kumkum">
                <SlokaIcon name={s.icon} />
              </span>
              <span className="min-w-0 flex-1 font-display text-xl break-words">{s.name}</span>
              <span className="shrink-0 text-soft">{s.view.today!.status === "completed" ? "Complete" : `${num(s.view.today!.target - s.view.today!.count)} left`}</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Switcher({ current }: { current: string }) {
  const slokas = usePractice().slokas.filter((s) => chantable(s) || s.id === current);
  const here = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    // Braces matter: newer browsers return a promise, which isn't a cleanup.
    here.current?.scrollIntoView({ inline: "center", block: "nearest" });
  }, []);
  if (slokas.length < 2) return null;
  return (
    <nav aria-label="Switch sloka" className="mb-5 flex max-w-full gap-2 overflow-x-auto p-1">
      {slokas.map((s) => (
        <button key={s.id} ref={s.id === current ? here : undefined} type="button" aria-current={s.id === current ? "true" : undefined} onClick={() => open(s.id)} className="flex min-h-11 max-w-52 shrink-0 items-center gap-2 rounded-full border border-line bg-paper px-4 text-soft aria-[current]:border-saffron aria-[current]:bg-gold/20 aria-[current]:text-ink">
          {s.view.today?.status === "completed" ? <Check size={18} className="shrink-0" aria-label="Complete" /> : <SlokaIcon name={s.icon} size={18} />}
          <span className="truncate">{s.name}</span>
        </button>
      ))}
    </nav>
  );
}

/** Holding Enter on a button repeats its click; only the first should count. */
const ignoreHeldKey = (e: KeyboardEvent) => e.repeat && e.preventDefault();

function Chant({ sloka }: { sloka: SlokaView }) {
  const { slokas, preferences, count, undo } = usePractice();
  const { journey, view, canUndo } = sloka;
  const [paused, setPaused] = useFlag(`sadhana:paused:${journey.id}`);
  const [focus, setFocus] = useState(false);
  const [pressed, setPressed] = useState(false);
  const [celebrate, setCelebrate] = useState(false);
  const lastTap = useRef(-Infinity);
  const still = useReducedMotion();
  const { today } = view;
  const complete = today?.status === "completed";
  const locked = paused || (complete && !journey.allowExtra);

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

  useEffect(() => {
    lastTap.current = performance.now() + SWITCH_GUARD_MS - TAP_GUARD_MS;
  }, []);

  function tap(e: MouseEvent, amount = 1) {
    if (paused || e.timeStamp - lastTap.current < TAP_GUARD_MS) return;
    lastTap.current = e.timeStamp;
    const wasComplete = complete;
    if (!today || !count(sloka.id, amount)) return;
    if (preferences.soundEnabled) beadSound();
    const total = today.count + amount;
    const finished = !wasComplete && total >= today.target;
    if (preferences.vibrationEnabled) haptic(finished ? [30, 60, 30, 60, 80] : Math.floor(total / MALA_BEADS) > Math.floor(today.count / MALA_BEADS) ? [16, 50, 16] : 12);
    if (finished) setCelebrate(true);
  }

  if (view.paused || !today)
    return (
      <div className="mx-auto flex max-w-md flex-col items-center text-center">
        <Switcher current={sloka.id} />
        <Diya className="mx-auto w-40" />
        <h1 className="mt-4 text-4xl">{sloka.name}</h1>
        <p className="mt-3 mb-8 text-lg text-soft">
          {view.paused
            ? "Paused. The days you rest aren't counted as missed."
            : view.phase === "upcoming"
            ? `Not begun yet. Counting opens on ${formatDate(journey.startDate, { weekday: "long", day: "numeric", month: "long" })}.`
            : `This journey has ended. You completed ${view.completedDays} of ${journey.totalDays} days, ${num(view.totalRepetitions)} repetitions in all.`}
        </p>
        {view.paused ? (
          <ResumeButton sloka={sloka} className="btn-main min-h-14 px-10 text-lg" />
        ) : (
          <Link href={view.phase === "upcoming" ? `/slokas/${sloka.id}/edit` : `/slokas/${sloka.id}#manage`} className="btn btn-main">
            {view.phase === "upcoming" ? "Change the start date" : "Extend or begin again"}
          </Link>
        )}
      </div>
    );

  const next = slokas.find((s) => s.id !== sloka.id && chantable(s) && s.view.today!.status !== "completed");
  const malas = Math.floor(today.count / MALA_BEADS);
  return (
    <>
      <div className={focus ? "fixed inset-0 z-30 flex flex-col items-center justify-center overflow-hidden bg-ground pt-[env(safe-area-inset-top)] pr-[max(1rem,env(safe-area-inset-right))] pb-[env(safe-area-inset-bottom)] pl-[max(1rem,env(safe-area-inset-left))] short:flex-row short:gap-6" : "mx-auto flex max-w-xl flex-col items-center"}>
        {!focus && <Switcher current={sloka.id} />}
        {!focus && (
          <header className="text-center">
            <h1 className="text-3xl sm:text-4xl">{sloka.name}</h1>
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
          <button type="button" aria-label="Undo last count" disabled={!canUndo} onClick={() => undo(sloka.id) && preferences.vibrationEnabled && haptic(8)} className="btn btn-quiet size-14 shrink-0 px-0">
            <Undo2 size={22} aria-hidden />
          </button>
          {complete && !journey.allowExtra ? (
            <p className="flex-1 text-center font-display text-xl">Complete for today.</p>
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
                <Pause size={19} aria-hidden /> Pause counting
              </button>
            )}
            {paused && <p className="mt-4 text-soft">Paused. Taps won&apos;t count until you resume.</p>}
            {sloka.text && (
              <p lang={SCRIPT_LANG[sloka.script]} className="mt-8 w-full border-t border-line pt-7 text-center font-display text-2xl leading-loose whitespace-pre-line">
                {sloka.text}
              </p>
            )}
          </>
        )}
      </div>
      <AnimatePresence>
        {celebrate && complete && <Completion today={today} total={view.totalRepetitions} finished={view.phase === "finished"} sloka={sloka} only={slokas.length === 1} next={next} onNext={() => next && open(next.id)} onClose={() => setCelebrate(false)} />}
      </AnimatePresence>
    </>
  );
}
