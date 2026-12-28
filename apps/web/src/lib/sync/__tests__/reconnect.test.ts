import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { SignalingTransport } from "../transports/signaling";

class FakeSocket {
  static readonly OPEN = 1;
  static all: FakeSocket[] = [];
  static isServerUp = true;
  readyState = 0;
  onmessage: ((event: { data: string }) => void) | null = null;
  onclose: (() => void) | null = null;
  onerror: (() => void) | null = null;

  constructor() {
    FakeSocket.all.push(this);
    const { isServerUp } = FakeSocket;
    setTimeout(() => {
      if (!isServerUp) {
        this.onerror?.();
        this.drop();
        return;
      }
      this.readyState = 1;
      this.onmessage?.({ data: JSON.stringify({ type: "welcome", peerId: "a", peers: [], time: 0 }) });
    }, 5);
  }
  drop() {
    this.readyState = 3;
    this.onclose?.();
  }
  close() {
    this.readyState = 3;
    setTimeout(() => this.onclose?.(), 1);
  }
}

describe("reconnecting", () => {
  let transport: SignalingTransport;

  beforeEach(async () => {
    vi.useFakeTimers();
    vi.stubGlobal("WebSocket", FakeSocket);
    FakeSocket.all = [];
    FakeSocket.isServerUp = true;
    transport = new SignalingTransport({ roomId: "cube" });
    void transport.connect();
    await vi.advanceTimersByTimeAsync(10);
    expect(transport.state).toBe("connected");
  });
  afterEach(async () => {
    await transport.disconnect();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it("comes back after dropping while offline", async () => {
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    FakeSocket.all[0].drop();
    await vi.advanceTimersByTimeAsync(2000);
    expect(transport.state).toBe("connected");
  });

  it("comes back however long the server's gone", async () => {
    FakeSocket.isServerUp = false;
    FakeSocket.all[0].drop();
    await vi.advanceTimersByTimeAsync(3_600_000);
    expect(transport.state).not.toBe("connected");
    FakeSocket.isServerUp = true;
    await vi.advanceTimersByTimeAsync(31_000);
    expect(transport.state).toBe("connected");
  });

  it("replaces a socket that only looks open once we're back online", async () => {
    window.dispatchEvent(new Event("online"));
    await vi.advanceTimersByTimeAsync(10);
    expect(FakeSocket.all).toHaveLength(2);
    expect(FakeSocket.all[0].readyState).toBe(3);
    expect(transport.state).toBe("connected");
  });

  it("stays gone once disconnected", async () => {
    await transport.disconnect();
    window.dispatchEvent(new Event("online"));
    await vi.advanceTimersByTimeAsync(60_000);
    expect(FakeSocket.all).toHaveLength(1);
    expect(transport.state).toBe("disconnected");
  });
});
