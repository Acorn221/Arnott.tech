import type { SpinnerEvent } from "./spinner-codec";

const TURN = Math.PI * 2;
export const WIN_ROTATION = TURN * 2;
export const HAND_TIMEOUT_MS = 1000;

interface Hand {
  rotation: number;
  timestamp: number;
  seenAt: number;
  held: boolean;
  origin: number;
}

export type TugResult = "won" | "lost" | null;

/**
 * Everyone holding the spinner pulls on it, and it sits at the average of their hands.
 */
export class TugOfWar {
  private hands = new Map<number, Hand>();
  private start: number | null = null;
  private hasWon = false;

  constructor(private readonly me: number) {}

  update(player: number, event: SpinnerEvent, spinner: number, now: number) {
    const previous = this.hands.get(player);
    // Messages can arrive out of order
    if (previous && event.timestamp < previous.timestamp) return;

    if (event.type === "release") {
      if (previous) {
        // The loser decides when they've lost, so both sides see the same result.
        // Allow half a turn, as each side sees the match start at a slightly different point.
        if (player !== this.me) {
          this.hasWon =
            this.isWinning(this.me, now, WIN_ROTATION - TURN / 2) &&
            !this.isWinning(player, now, 0);
        }
        previous.held = false;
        previous.timestamp = event.timestamp;
      }
      this.checkStart(spinner, now);
      return;
    }

    if (previous && this.isActive(previous, now)) {
      previous.rotation = event.rotation;
      previous.timestamp = event.timestamp;
      previous.seenAt = now;
      return;
    }
    if (previous?.timestamp === event.timestamp) return;

    this.hands.set(player, {
      rotation: event.rotation,
      timestamp: event.timestamp,
      seenAt: now,
      held: true,
      origin: event.rotation,
    });
    this.checkStart(spinner, now);
  }

  holders(now: number): number[] {
    return [...this.hands]
      .filter(([, hand]) => this.isActive(hand, now))
      .map(([player]) => player);
  }

  /** Where the hands are holding the spinner, or null if nobody is */
  rotation(now: number): number | null {
    const active = this.active(now);
    if (active.length === 0) return null;
    return active.reduce((sum, hand) => sum + hand.rotation, 0) / active.length;
  }

  /** Our result, reported once when the match ends */
  takeResult(now: number): TugResult {
    if (this.hasWon) {
      this.hasWon = false;
      return "won";
    }
    this.checkStart(null, now);
    const rotation = this.rotation(now);
    if (this.start === null || rotation === null) return null;
    if (!this.holders(now).includes(this.me)) return null;
    if (Math.abs(rotation - this.start) < WIN_ROTATION) return null;
    return this.isWinning(this.me, now, 0) ? null : "lost";
  }

  /** Whether the spinner has moved at least this far the way the player is pulling */
  private isWinning(player: number, now: number, distance: number) {
    const hand = this.hands.get(player);
    const rotation = this.rotation(now);
    if (!hand || !this.isActive(hand, now)) return false;
    if (this.start === null || rotation === null) return false;
    const moved = rotation - this.start;
    return (
      Math.abs(moved) >= distance && (hand.rotation - hand.origin) * moved > 0
    );
  }

  private isActive(hand: Hand, now: number) {
    return hand.held && now - hand.seenAt < HAND_TIMEOUT_MS;
  }

  private active(now: number) {
    return [...this.hands.values()].filter((hand) => this.isActive(hand, now));
  }

  /** A match starts when a second hand grabs on, and ends when only one is left */
  private checkStart(spinner: number | null, now: number) {
    const active = this.active(now);
    if (active.length < 2) {
      this.start = null;
    } else if (this.start === null && spinner !== null) {
      this.start = spinner;
      for (const hand of active) hand.origin = hand.rotation;
    }
  }
}
