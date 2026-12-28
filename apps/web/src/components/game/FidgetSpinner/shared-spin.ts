import { type SpinnerEvent, type SpinnerState, spinnerStateComputer } from "./spinner-codec";

/** Close enough that nobody could see the difference */
const MAX_ERROR_MS = 100;
/** Further ahead than any clock should be, so timestamps can't be used up */
const MAX_AHEAD_MS = 24 * 60 * 60 * 1000;

const isAfter = (a: SpinnerEvent, b: SpinnerEvent) =>
  a.timestamp === b.timestamp ? a.player > b.player : a.timestamp > b.timestamp;

/**
 * The last thing anyone did to the spinner. Each timestamp is after everything seen so
 * far, so a clock that's ahead can't stop anyone else having a go.
 */
export class SharedSpin {
  private latest: { event: SpinnerEvent; startedAt: number } | null = null;

  get event() {
    return this.latest?.event ?? null;
  }

  nextTimestamp(now: number) {
    return Math.max(now, (this.latest?.event.timestamp ?? 0) + 1);
  }

  /** Something we did */
  set(event: SpinnerEvent, now: number) {
    this.latest = { event, startedAt: now };
  }

  /** Something someone else did, unless we've seen something later */
  receive(event: SpinnerEvent, now: number) {
    if (event.timestamp > now + MAX_AHEAD_MS) return;
    if (this.latest && !isAfter(event, this.latest.event)) return;
    this.latest = { event, startedAt: Math.min(event.timestamp, now) };
  }

  compute(now: number): SpinnerState {
    if (!this.latest) return spinnerStateComputer.initialState();
    const { event, startedAt } = this.latest;
    return spinnerStateComputer.compute({ ...event, timestamp: startedAt }, now);
  }

  /** For someone who's just joined, who can't tell how long it's been if it's timed ahead */
  toShare(now: number): SpinnerEvent | null {
    if (!this.latest) return null;
    const { event, startedAt } = this.latest;
    if (event.type !== "release" || event.timestamp - startedAt < MAX_ERROR_MS) return event;
    return { ...event, ...this.compute(now) };
  }
}
