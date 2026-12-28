import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { LeaderElection } from "../leader-election";

class FakeChannel {
  static all = new Set<FakeChannel>();
  onmessage: ((event: { data: unknown }) => void) | null = null;
  isFrozen = false;
  constructor() {
    FakeChannel.all.add(this);
  }
  postMessage(data: unknown) {
    for (const other of FakeChannel.all) {
      if (other !== this) setTimeout(() => !other.isFrozen && other.onmessage?.({ data }), 1);
    }
  }
  close() {
    FakeChannel.all.delete(this);
  }
}

describe("LeaderElection", () => {
  const elections: LeaderElection[] = [];
  const open = (heartbeatInterval?: number) => {
    const election = new LeaderElection({ roomId: "test", heartbeatInterval });
    elections.push(election);
    void election.start();
    return election;
  };

  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal("BroadcastChannel", FakeChannel);
  });
  afterEach(() => {
    for (const election of elections.splice(0)) election.stop();
    FakeChannel.all.clear();
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it("keeps one leader while its timers are slowed to one a minute", async () => {
    const a = open(60_000);
    await vi.advanceTimersByTimeAsync(300);
    const b = open();
    const onBecomeLeader = vi.fn();
    b.onBecomeLeader = onBecomeLeader;
    await vi.advanceTimersByTimeAsync(180_000);
    expect(a.isLeader).toBe(true);
    expect(onBecomeLeader).not.toHaveBeenCalled();
  });

  it("goes back to one leader after a frozen tab wakes up", async () => {
    const a = open();
    const [channel] = FakeChannel.all;
    await vi.advanceTimersByTimeAsync(300);
    const b = open();
    await vi.advanceTimersByTimeAsync(300);
    const post = vi.spyOn(channel, "postMessage").mockImplementation(() => undefined);
    channel.isFrozen = true;
    await vi.advanceTimersByTimeAsync(3000);
    expect(b.isLeader).toBe(true);
    post.mockRestore();
    channel.isFrozen = false;
    await vi.advanceTimersByTimeAsync(500);
    expect([a.isLeader, b.isLeader]).toEqual([true, false]);
  });

  it("takes over when the leader closes", async () => {
    const a = open();
    await vi.advanceTimersByTimeAsync(300);
    const b = open();
    await vi.advanceTimersByTimeAsync(300);
    a.stop();
    await vi.advanceTimersByTimeAsync(2000);
    expect(b.isLeader).toBe(true);
  });

  it("never leads once stopped", async () => {
    const election = open();
    const onBecomeLeader = vi.fn();
    election.onBecomeLeader = onBecomeLeader;
    election.stop();
    await vi.advanceTimersByTimeAsync(5000);
    expect(onBecomeLeader).not.toHaveBeenCalled();
  });
});
