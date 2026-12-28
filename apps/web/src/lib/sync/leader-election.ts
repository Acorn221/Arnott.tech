/**
 * LeaderElection - Isolated leader election via BroadcastChannel.
 *
 * Only one tab in a browser should connect to the signaling server.
 * Other tabs relay through BroadcastChannel via the leader.
 *
 * Election rules:
 * - Oldest tab (lowest timestamp) wins
 * - Tie-breaker: lowest tabId
 * - Leader sends heartbeats, but browsers slow these down while it's hidden
 * - Follower asks after a leader that's gone quiet, and takes over if it doesn't
 *   answer, as answering isn't slowed down
 * - If two tabs both lead, the older one tells the other to stop
 */

import { createLogger } from "@arnott/logger";

import {
  LEADER_ANSWER_TIMEOUT_MS,
  LEADER_HEARTBEAT_INTERVAL_MS,
  LEADER_INITIAL_CHECK_DELAY_MS,
  LEADER_TIMEOUT_MS,
} from "./config";

const log = createLogger("sync:leader");

/** Leader election message types */
interface ElectionMessage {
  type: "heartbeat" | "claim" | "ping";
  tabId: string;
  timestamp: number;
}

export interface LeaderElectionOptions {
  /** Room ID for scoping the election */
  roomId: string;
  /** Optional tab ID (generated if not provided) */
  tabId?: string;
  /** Heartbeat interval in ms */
  heartbeatInterval?: number;
  /** Leader timeout in ms */
  leaderTimeout?: number;
}

/**
 * Isolated leader election.
 *
 * Usage:
 * ```ts
 * const election = new LeaderElection({ roomId: "spinner" });
 * election.onBecomeLeader = () => connectSignaling();
 * election.onBecomeFollower = () => disconnectSignaling();
 * await election.start();
 * ```
 */
export class LeaderElection {
  private channel: BroadcastChannel | null = null;
  private readonly tabId: string;
  private readonly tabTimestamp: number;
  private readonly roomId: string;
  private readonly heartbeatInterval: number;
  private readonly leaderTimeoutMs: number;

  private _isLeader = false;
  private _leaderId: string | null = null;
  private heartbeatTimer: number | null = null;
  private watchdogTimer: number | null = null;
  private started = false;
  private onLeaderFound: (() => void) | null = null;

  // --- Callbacks ---
  onBecomeLeader: (() => void) | null = null;
  onBecomeFollower: ((leaderId: string) => void) | null = null;
  onLeaderLost: (() => void) | null = null;

  constructor(options: LeaderElectionOptions) {
    this.roomId = options.roomId;
    this.tabId = options.tabId ?? `tab-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
    this.tabTimestamp = Date.now();
    this.heartbeatInterval = options.heartbeatInterval ?? LEADER_HEARTBEAT_INTERVAL_MS;
    this.leaderTimeoutMs = options.leaderTimeout ?? LEADER_TIMEOUT_MS;
  }

  /** Whether this tab is the leader */
  get isLeader(): boolean {
    return this._isLeader;
  }

  /** Current leader's tab ID (null if unknown) */
  get leaderId(): string | null {
    return this._leaderId;
  }

  /** This tab's ID */
  get myTabId(): string {
    return this.tabId;
  }

  /**
   * Start the leader election.
   * Waits briefly for an existing leader before claiming.
   */
  async start(): Promise<void> {
    if (this.started) return;
    this.started = true;

    // Open election channel
    this.channel = new BroadcastChannel(`leader-${this.roomId}`);
    this.channel.onmessage = (e: MessageEvent<ElectionMessage>) => {
      this.handleMessage(e.data);
    };

    // Check for existing leader
    const hasLeader = await this.checkForLeader();
    // Stopped while waiting
    if (!this.started) return;

    if (hasLeader) {
      this._isLeader = false;
      this.startWatchdog();
      log.debug("Became follower", { leaderId: this._leaderId });
      if (this._leaderId !== null) {
        this.onBecomeFollower?.(this._leaderId);
      }
    } else {
      await this.claimLeadership();
    }

    // Handle page close
    window.addEventListener("beforeunload", this.handleBeforeUnload);
  }

  /**
   * Stop the leader election.
   */
  stop(): void {
    if (!this.started) return;
    this.started = false;

    // Stop timers
    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
    if (this.watchdogTimer) {
      clearTimeout(this.watchdogTimer);
      this.watchdogTimer = null;
    }

    // Close channel
    this.channel?.close();
    this.channel = null;

    // Cleanup
    this._isLeader = false;
    this._leaderId = null;
    window.removeEventListener("beforeunload", this.handleBeforeUnload);
  }

  /**
   * Check if there's an existing leader (wait for heartbeat).
   */
  private async checkForLeader(): Promise<boolean> {
    return new Promise((resolve) => {
      const finish = (hasLeader: boolean) => {
        clearTimeout(timeout);
        this.onLeaderFound = null;
        resolve(hasLeader);
      };
      const timeout = setTimeout(() => finish(false), LEADER_INITIAL_CHECK_DELAY_MS);
      this.onLeaderFound = () => finish(true);
      this.ping();
    });
  }

  /** Ask for a heartbeat now */
  private ping(): void {
    this.sendMessage({ type: "ping", tabId: this.tabId, timestamp: this.tabTimestamp });
  }

  /**
   * Claim leadership.
   */
  private async claimLeadership(): Promise<void> {
    this._isLeader = true;
    this._leaderId = this.tabId;

    log.debug("Claimed leadership", { tabId: this.tabId });

    // Announce claim
    this.sendMessage({ type: "claim", tabId: this.tabId, timestamp: this.tabTimestamp });

    // Start heartbeat
    this.startHeartbeat();

    this.onBecomeLeader?.();
  }

  /**
   * Yield leadership to another tab.
   */
  private yieldTo(newLeaderId: string): void {
    if (!this._isLeader) return;

    log.debug("Yielding leadership", { newLeader: newLeaderId });

    this._isLeader = false;
    this._leaderId = newLeaderId;

    // Stop heartbeat
    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }

    // Start watching for new leader
    this.startWatchdog();

    this.onBecomeFollower?.(newLeaderId);
  }

  /**
   * Start sending heartbeats.
   */
  private startHeartbeat(): void {
    // Send immediate heartbeat
    this.sendHeartbeat();

    // Send periodically
    this.heartbeatTimer = window.setInterval(() => {
      this.sendHeartbeat();
    }, this.heartbeatInterval);
  }

  private sendHeartbeat(): void {
    this.sendMessage({ type: "heartbeat", tabId: this.tabId, timestamp: this.tabTimestamp });
  }

  /**
   * Start watching for leader timeout.
   */
  private startWatchdog(): void {
    this.resetWatchdog();
  }

  /**
   * Reset the leader timeout watchdog.
   */
  private resetWatchdog(): void {
    if (this.watchdogTimer) {
      clearTimeout(this.watchdogTimer);
    }

    this.watchdogTimer = window.setTimeout(() => {
      log.debug("Leader's gone quiet");
      this.ping();
      this.watchdogTimer = window.setTimeout(() => {
        this.watchdogTimer = null;
        this.onLeaderLost?.();
        void this.claimLeadership();
      }, LEADER_ANSWER_TIMEOUT_MS);
    }, this.leaderTimeoutMs);
  }

  /**
   * Handle incoming election messages.
   */
  private handleMessage(msg: ElectionMessage): void {
    if (msg.type === "ping") {
      if (this._isLeader) this.sendHeartbeat();
    } else if (!this._isLeader) {
      this._leaderId = msg.tabId;
      this.resetWatchdog();
      this.onLeaderFound?.();
    } else if (this.shouldYieldTo(msg.tabId, msg.timestamp)) {
      this.yieldTo(msg.tabId);
    } else {
      this.sendHeartbeat();
    }
  }

  /**
   * Determine if we should yield to another tab.
   */
  private shouldYieldTo(otherTabId: string, otherTimestamp: number): boolean {
    // Lower timestamp wins (older tab)
    if (otherTimestamp !== this.tabTimestamp) {
      return otherTimestamp < this.tabTimestamp;
    }
    // Tie-breaker: lower tabId
    return otherTabId < this.tabId;
  }

  /**
   * Handle page unload - stop heartbeat.
   */
  private handleBeforeUnload = (): void => {
    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
  };

  /**
   * Send a message to other tabs.
   */
  private sendMessage(msg: ElectionMessage): void {
    this.channel?.postMessage(msg);
  }
}
