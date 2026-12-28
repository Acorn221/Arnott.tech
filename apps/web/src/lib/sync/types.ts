/**
 * Core sync interfaces for building synced components.
 */

/**
 * Computes current state from an event at a given timestamp.
 * Handles deterministic physics simulation for predictive state.
 */
export interface StateComputer<TEvent, TState> {
  /** Compute current state from event at timestamp `now` */
  compute(event: TEvent, now: number): TState;

  /** Return initial state (before any events) */
  initialState(): TState;
}
