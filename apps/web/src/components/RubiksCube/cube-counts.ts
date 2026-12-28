import { useSyncExternalStore } from "react";

export interface Counts {
  /** Turns anyone's ever made */
  turns: number;
  /** Times it's gone from scrambled to solved */
  solves: number;
}

/** Null until the server's told us */
let counts: Counts | null = null;
const listeners = new Set<() => void>();

export const setCounts = (next: Counts | null) => {
  counts = next;
  for (const listener of listeners) listener();
};

export const addTurn = () => {
  if (counts) setCounts({ ...counts, turns: counts.turns + 1 });
};

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

export const useCubeCounts = () => useSyncExternalStore(subscribe, () => counts);
