import { describe, expect, it } from "vitest";

import {
  decodeSpinnerEvent,
  encodeSpinnerEvent,
  type SpinnerEvent,
} from "../spinner-codec";
import { HAND_TIMEOUT_MS, TugOfWar } from "../tug-of-war";

const TURN = Math.PI * 2;
const [ME, THEM] = [1, 2];

const drag = (player: number, rotation: number, timestamp: number): SpinnerEvent => ({
  type: "drag",
  rotation,
  timestamp,
  velocity: 0,
  player,
});

const release = (player: number, timestamp: number): SpinnerEvent => ({
  ...drag(player, 0, timestamp),
  type: "release",
  velocity: 0,
});

const startMatch = (me = ME) => {
  const tug = new TugOfWar(me);
  tug.update(ME, drag(ME, 0, 0), 0, 0);
  tug.update(THEM, drag(THEM, 0, 0), 0, 0);
  return tug;
};

describe("TugOfWar", () => {
  it("follows a single hand exactly", () => {
    const tug = new TugOfWar(ME);
    tug.update(ME, drag(ME, 0, 0), 0, 0);
    tug.update(ME, drag(ME, TURN * 5, 1), 0, 1);
    expect(tug.rotation(1)).toBe(TURN * 5);
    expect(tug.takeResult(1)).toBeNull();
  });

  it("stays put when both pull equally hard", () => {
    const tug = startMatch();
    tug.update(ME, drag(ME, 30, 1), 0, 1);
    tug.update(THEM, drag(THEM, -30, 1), 0, 1);
    expect(tug.rotation(1)).toBe(0);
    expect(tug.takeResult(1)).toBeNull();
  });

  it("makes the loser let go, which tells the winner they won", () => {
    const [mine, theirs] = [startMatch(ME), startMatch(THEM)];
    for (const tug of [mine, theirs]) {
      tug.update(THEM, drag(THEM, -TURN, 1), 0, 1);
      tug.update(ME, drag(ME, TURN * 5, 1), 0, 1);
    }
    expect(mine.takeResult(1)).toBeNull();
    expect(theirs.takeResult(1)).toBe("lost");

    mine.update(THEM, release(THEM, 2), 0, 2);
    expect(mine.takeResult(2)).toBe("won");
    expect(mine.takeResult(3)).toBeNull();
  });

  it("isn't a win if they let go early", () => {
    const tug = startMatch();
    tug.update(ME, drag(ME, TURN, 1), 0, 1);
    tug.update(THEM, release(THEM, 2), 0, 2);
    expect(tug.takeResult(2)).toBeNull();
  });

  it("has no loser when both pull the same way", () => {
    const [mine, theirs] = [startMatch(ME), startMatch(THEM)];
    for (const tug of [mine, theirs]) {
      tug.update(ME, drag(ME, TURN * 3, 1), 0, 1);
      tug.update(THEM, drag(THEM, TURN * 4, 1), 0, 1);
      expect(tug.takeResult(1)).toBeNull();
    }
  });

  it("drops hands that release or go quiet, and ignores late drags", () => {
    const tug = startMatch();
    tug.update(THEM, release(THEM, 5), 0, 5);
    tug.update(THEM, drag(THEM, 9, 4), 0, 6);
    expect(tug.holders(6)).toEqual([ME]);
    expect(tug.holders(HAND_TIMEOUT_MS + 6)).toEqual([]);
  });

  it("agrees on the position after a hand drops out and comes back", () => {
    const tug = startMatch();
    const later = HAND_TIMEOUT_MS + 1;
    tug.update(ME, drag(ME, TURN * 3, later), 0, later);
    tug.update(THEM, drag(THEM, -TURN, later), TURN * 3, later);
    expect(tug.rotation(later)).toBe(TURN);
  });
});

describe("spinner codec", () => {
  it("round-trips the player and accepts older messages without one", () => {
    const event = drag(4_000_000_000, 3, 7);
    const encoded = encodeSpinnerEvent(event);
    expect(decodeSpinnerEvent(encoded)).toEqual(event);
    expect(decodeSpinnerEvent(encoded.slice(0, 25))).toEqual({ ...event, player: 0 });
  });
});
