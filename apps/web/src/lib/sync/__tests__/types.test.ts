import { describe, expect,it } from "vitest";

import {
  getBestTransport,
  TRANSPORT_PRIORITY,
  type TransportType,
} from "../interfaces/types";

describe("TRANSPORT_PRIORITY", () => {
  it("has broadcast as highest priority (0)", () => {
    expect(TRANSPORT_PRIORITY.broadcast).toBe(0);
  });

  it("has webrtc as second priority (1)", () => {
    expect(TRANSPORT_PRIORITY.webrtc).toBe(1);
  });

  it("orders correctly: broadcast < webrtc", () => {
    expect(TRANSPORT_PRIORITY.broadcast).toBeLessThan(TRANSPORT_PRIORITY.webrtc);
  });
});

describe("getBestTransport", () => {
  it("returns null for empty set", () => {
    const transports = new Set<TransportType>();

    expect(getBestTransport(transports)).toBeNull();
  });

  it("returns broadcast when available", () => {
    const transports = new Set<TransportType>(["webrtc", "broadcast"]);

    expect(getBestTransport(transports)).toBe("broadcast");
  });

  it("prefers broadcast over webrtc", () => {
    const transports = new Set<TransportType>(["webrtc", "broadcast"]);

    expect(getBestTransport(transports)).toBe("broadcast");
  });

  it("handles single broadcast", () => {
    const transports = new Set<TransportType>(["broadcast"]);

    expect(getBestTransport(transports)).toBe("broadcast");
  });

  it("handles single webrtc", () => {
    const transports = new Set<TransportType>(["webrtc"]);

    expect(getBestTransport(transports)).toBe("webrtc");
  });
});
