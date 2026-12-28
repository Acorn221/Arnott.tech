import { afterEach, describe, expect, it } from "vitest";

import { getTime, setServerTime } from "../clock";

describe("getTime", () => {
  afterEach(() => setServerTime(Date.now(), Date.now()));

  it("corrects a clock that's wrong", () => {
    for (const error of [-60_000, 60_000]) {
      setServerTime(Date.now() + error, Date.now());
      expect(Math.abs(getTime() - (Date.now() + error))).toBeLessThan(20);
    }
  });

  it("leaves one that's right alone, so tabs agree exactly", () => {
    setServerTime(Date.now() - 300, Date.now());
    expect(Math.abs(getTime() - Date.now())).toBeLessThan(20);
  });

  it("doesn't blame the clock when the page was slow to get the answer", () => {
    setServerTime(Date.now() - 4000, Date.now() - 4100);
    expect(Math.abs(getTime() - Date.now())).toBeLessThan(20);
  });
});
