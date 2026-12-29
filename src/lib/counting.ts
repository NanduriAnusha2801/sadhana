import type { OpOutcome } from "./types";

export interface CountState {
  count: number;
  /** Sizes of additions that can still be undone, oldest first. */
  undoStack: number[];
}

type Step = { kind: "ADD"; amount: number } | { kind: "UNDO" };

/**
 * The single rule for how a tap changes a day's count. The server runs it as
 * the authority; the client runs the same function to show taps instantly.
 */
export function applyStep(
  state: CountState,
  step: Step,
  rules: { target: number; allowExtra: boolean },
): { state: CountState; applied: number; outcome: OpOutcome } {
  if (step.kind === "UNDO") {
    const last = state.undoStack.at(-1);
    if (last === undefined) return { state, applied: 0, outcome: "nothing-to-undo" };
    return {
      state: { count: Math.max(0, state.count - last), undoStack: state.undoStack.slice(0, -1) },
      applied: -last,
      outcome: "applied",
    };
  }
  const room = rules.allowExtra ? Infinity : Math.max(0, rules.target - state.count);
  const applied = Math.min(step.amount, room);
  if (applied === 0) return { state, applied: 0, outcome: "capped" };
  return {
    state: { count: state.count + applied, undoStack: [...state.undoStack, applied] },
    applied,
    outcome: "applied",
  };
}

export const isComplete = (day: { count: number; target: number }) => day.count >= day.target;
