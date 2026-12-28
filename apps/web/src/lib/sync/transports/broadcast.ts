/**
 * BroadcastTransport - Local tab sync via BroadcastChannel.
 *
 * Fastest transport (~1ms latency) but only works within same browser.
 * Implements the ITransport interface.
 *
 * Key characteristics:
 * - All messages are broadcast to all tabs (no peer-specific send)
 * - Peers are discovered implicitly when they send messages
 * - No connection handshake - just open the channel
 */

import { createLogger } from "@arnott/logger";

import { PRESENCE_INTERVAL_MS, PRESENCE_TIMEOUT_MS } from "../config";
import type { ITransport } from "../interfaces/transport";
import { SYNC_ROOM_ID, type TransportConfig,type TransportState } from "../interfaces/types";

const log = createLogger("sync:broadcast");

/** Generate unique tab ID */
function generateTabId(): string {
  return `tab-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

/** Message types */
type BroadcastMessageType = "data" | "presence" | "leave" | "ping";

/** Message format sent over BroadcastChannel */
interface BroadcastMessage {
  type: BroadcastMessageType;
  sourceTabId: string;
  payload?: Uint8Array; // Use Uint8Array for reliable structured clone
  timestamp: number;
}

/**
 * BroadcastTransport - local tab communication via BroadcastChannel.
 *
 * Note: BroadcastChannel is always broadcast - there's no way to send
 * to a specific peer. The send(peerId, data) method still broadcasts,
 * but the coordinator can use peerId for logging/tracking.
 */
export class BroadcastTransport implements ITransport {
  readonly type = "broadcast" as const;

  private channel: BroadcastChannel | null = null;
  private readonly tabId = generateTabId();
  private _state: TransportState = "disconnected";
  /** When we last heard from each tab */
  private lastSeen = new Map<string, number>();
  /** When we checked on tabs that had gone quiet */
  private pingedAt: number | null = null;
  private presenceInterval: ReturnType<typeof setInterval> | null = null;

  // --- Callbacks ---
  onReceive: ((peerId: string, data: ArrayBuffer) => void) | null = null;
  onPeerReachable: ((peerId: string, isLocal: boolean) => void) | null = null;
  onPeerUnreachable: ((peerId: string) => void) | null = null;
  onStateChange: ((state: TransportState) => void) | null = null;

  get state(): TransportState {
    return this._state;
  }

  get isSupported(): boolean {
    return typeof BroadcastChannel !== "undefined";
  }

  getLocalId(): string {
    return this.tabId;
  }

  async connect(_config: TransportConfig = {}): Promise<void> {
    if (!this.isSupported) {
      throw new Error("BroadcastChannel not supported");
    }

    if (this._state === "connected") {
      return;
    }

    this.setState("connecting");

    const channelName = `sync-${SYNC_ROOM_ID}`;
    log.debug("Opening channel", { channelName, tabId: this.tabId });
    this.channel = new BroadcastChannel(channelName);

    this.channel.onmessage = (event: MessageEvent) => {
      this.handleMessage(event);
    };

    this.channel.onmessageerror = () => {
      log.debug("Message parse error");
    };

    this.setState("connected");

    // Start presence announcements to help discover peers
    this.startPresence();
  }

  /**
   * Start periodic presence announcements.
   */
  private startPresence(): void {
    // Announce immediately
    this.announcePresence();

    // Then announce periodically
    this.presenceInterval = setInterval(() => {
      this.announcePresence();
      this.removeQuietTabs();
    }, PRESENCE_INTERVAL_MS);
    window.addEventListener("pagehide", this.announceLeaving);
  }

  /**
   * Stop presence announcements.
   */
  private stopPresence(): void {
    window.removeEventListener("pagehide", this.announceLeaving);
    if (this.presenceInterval) {
      clearInterval(this.presenceInterval);
      this.presenceInterval = null;
    }
  }

  /**
   * Announce our presence to other tabs.
   */
  private announcePresence(): void {
    this.announce("presence");
  }

  private announceLeaving = (): void => {
    this.announce("leave");
  };

  private announce(type: "presence" | "leave" | "ping"): void {
    if (!this.channel || this._state !== "connected") return;

    const message: BroadcastMessage = {
      type,
      sourceTabId: this.tabId,
      timestamp: performance.now(),
    };

    this.channel.postMessage(message);
  }

  private removeQuietTabs(): void {
    const now = performance.now();
    const { pingedAt } = this;
    if (pingedAt !== null) {
      if (now - pingedAt < PRESENCE_TIMEOUT_MS) return;
      this.pingedAt = null;
      for (const [tabId, seenAt] of this.lastSeen) if (seenAt < pingedAt) this.removeTab(tabId);
    }
    if ([...this.lastSeen.values()].some((seenAt) => now - seenAt > PRESENCE_TIMEOUT_MS)) {
      this.pingedAt = now;
      this.announce("ping");
    }
  }

  private removeTab(tabId: string): void {
    if (this.lastSeen.delete(tabId)) this.onPeerUnreachable?.(tabId);
  }

  async disconnect(): Promise<void> {
    this.stopPresence();
    this.announceLeaving();
    this.lastSeen.clear();
    this.pingedAt = null;

    if (this.channel) {
      this.channel.close();
      this.channel = null;
    }
    this.setState("disconnected");
  }

  /**
   * Broadcast data to all peers.
   * This is the primary send method for BroadcastChannel.
   */
  broadcast(data: ArrayBuffer): void {
    this.sendInternal(data);
  }

  /**
   * Send data to a specific peer.
   * Note: BroadcastChannel can't target specific peers,
   * so this just broadcasts. Coordinator handles dedup.
   */
  send(peerId: string, data: ArrayBuffer): void {
    // BroadcastChannel is always broadcast - log the intended target
    log.debug("Send to peer (broadcast)", { peerId });
    this.sendInternal(data);
  }

  /**
   * Internal send implementation.
   */
  private sendInternal(data: ArrayBuffer): void {
    if (this._state !== "connected" || !this.channel) {
      log.debug("Send skipped - not connected", { state: this._state });
      return;
    }

    const message: BroadcastMessage = {
      type: "data",
      sourceTabId: this.tabId,
      payload: new Uint8Array(data),
      timestamp: performance.now(),
    };

    log.debug("Sending", { tabId: this.tabId, payloadLength: message.payload?.byteLength });
    this.channel.postMessage(message);
  }

  /**
   * Handle incoming message from BroadcastChannel.
   */
  private handleMessage(event: MessageEvent): void {
    const msg = event.data as BroadcastMessage;

    // Validate message format
    if (!msg || typeof msg.sourceTabId !== "string") {
      log.debug("Invalid message format", { msg });
      return;
    }

    // Skip messages from self
    if (msg.sourceTabId === this.tabId) {
      return;
    }

    if (msg.type === "leave") {
      this.removeTab(msg.sourceTabId);
      return;
    }

    this.lastSeen.set(msg.sourceTabId, performance.now());

    // Report peer reachable (all broadcast peers are local)
    this.onPeerReachable?.(msg.sourceTabId, true);

    if (msg.type === "ping") {
      this.announcePresence();
      return;
    }

    // Handle presence-only messages (no data to forward)
    if (msg.type === "presence") {
      log.debug("Presence received", { from: msg.sourceTabId });
      return;
    }

    // Handle data messages
    if (msg.type === "data" && msg.payload) {
      log.debug("Received message", { from: msg.sourceTabId, payloadLength: msg.payload.byteLength });

      // Convert Uint8Array back to ArrayBuffer
      // Note: payload.buffer might be a SharedArrayBuffer, so we create a new ArrayBuffer
      const data = new Uint8Array(msg.payload).buffer;

      // Report received data
      this.onReceive?.(msg.sourceTabId, data);
    }
  }

  private setState(state: TransportState): void {
    if (this._state !== state) {
      this._state = state;
      this.onStateChange?.(state);
    }
  }
}
