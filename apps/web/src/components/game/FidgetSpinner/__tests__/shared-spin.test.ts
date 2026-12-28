import { describe, expect, it } from "vitest";

import { SharedSpin } from "../shared-spin";
import { decodeSpinnerEvent, encodeSpinnerEvent, type SpinnerEvent } from "../spinner-codec";

const spin = (player: number, timestamp: number, velocity = 30): SpinnerEvent => ({
  type: "release",
  rotation: 1,
  velocity,
  timestamp,
  player,
});

const NOW = 1_000_000_000;

describe("SharedSpin", () => {
  it("lets the latest spin win, however wrong anyone's clock is", () => {
    for (const skew of [-3_600_000, -3000, 3000, 3_600_000]) {
      const [a, b] = [new SharedSpin(), new SharedSpin()];
      const send = (from: SharedSpin, to: SharedSpin, player: number, fromNow: number, toNow: number) => {
        const event = spin(player, from.nextTimestamp(fromNow), player * 10);
        from.set(event, fromNow);
        to.receive(event, toNow);
        expect(to.event).toEqual(event);
      };
      send(a, b, 1, NOW, NOW + skew);
      send(b, a, 2, NOW + 100 + skew, NOW + 100);
      send(a, b, 1, NOW + 200, NOW + 200 + skew);
    }
  });

  it("agrees on spins made at once", () => {
    const [a, b] = [new SharedSpin(), new SharedSpin()];
    a.set(spin(1, NOW), NOW);
    b.set(spin(2, NOW), NOW);
    a.receive(spin(2, NOW), NOW);
    b.receive(spin(1, NOW), NOW);
    expect(a.event).toEqual(b.event);
  });

  it("shows everyone the same, however late they hear about it", () => {
    const [a, b, c] = [new SharedSpin(), new SharedSpin(), new SharedSpin()];
    const event = spin(1, NOW, 40);
    a.set(event, NOW);
    b.receive(event, NOW + 900);
    const shared = a.toShare(NOW + 5000);
    if (!shared) throw new Error("Nothing to share");
    c.receive(shared, NOW + 5100);
    expect(b.compute(NOW + 6000)).toEqual(a.compute(NOW + 6000));
    expect(c.compute(NOW + 6000)).toEqual(a.compute(NOW + 6000));
  });

  it("slows down even if it's timed ahead, for someone who joins too", () => {
    const [a, b] = [new SharedSpin(), new SharedSpin()];
    a.receive(spin(1, NOW + 3_600_000, 40), NOW);
    const later = NOW + 5000;
    expect(a.compute(later).velocity).toBeLessThan(35);
    const shared = a.toShare(later);
    if (!shared) throw new Error("Nothing to share");
    b.receive(shared, later);
    expect(b.compute(later + 1000).velocity).toBeCloseTo(a.compute(later + 1000).velocity, 1);
  });

  it("ignores times that would stop anyone else having a go", () => {
    const shared = new SharedSpin();
    shared.receive(spin(1, Number.MAX_SAFE_INTEGER), NOW);
    expect(shared.event).toBeNull();
  });
});

describe("decodeSpinnerEvent", () => {
  it("ignores numbers that make no sense", () => {
    const bad = [
      { ...spin(1, NOW), rotation: NaN },
      spin(1, NOW, NaN),
      spin(1, NOW, Infinity),
      spin(1, -1e300),
    ];
    for (const event of bad) expect(decodeSpinnerEvent(encodeSpinnerEvent(event))).toBeNull();
    expect(decodeSpinnerEvent(new ArrayBuffer(0))).toBeNull();
    expect(decodeSpinnerEvent(encodeSpinnerEvent(spin(1, NOW)).slice(0, 20))).toBeNull();
  });
});
