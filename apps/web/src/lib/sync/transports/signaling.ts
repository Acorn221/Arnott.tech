/**
 * SignalingTransport - WebRTC data channels between browsers.
 *
 * The WebSocket only introduces peers to each other. If two peers can't connect
 * directly, WebRTC goes through Cloudflare's TURN servers.
 */

import { createLogger } from "@arnott/logger";

import { setServerTime } from "../clock";
import {
  RECONNECT_BACKOFF_MULTIPLIER,
  RECONNECT_INITIAL_DELAY_MS,
  RECONNECT_MAX_DELAY_MS,
  WEBRTC_CONNECTION_TIMEOUT_MS,
  WEBRTC_MAX_ATTEMPTS,
  WEBRTC_RETRY_DELAY_MS,
} from "../config";
import type { ITransport } from "../interfaces/transport";
import {
  SYNC_ROOM_ID,
  type TransportConfig,
  type TransportState,
} from "../interfaces/types";

const log = createLogger("sync:signaling");
const rtcLog = createLogger("sync:webrtc");

function getWsUrl(signalingUrl?: string): string {
  if (signalingUrl) {
    return signalingUrl;
  }
  const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
  return `${protocol}//${window.location.host}`;
}

const DEFAULT_ICE_SERVERS: RTCIceServer[] = [
  { urls: "stun:stun.cloudflare.com:3478" },
];

const DEFAULT_RECONNECT_BACKOFF = {
  initial: RECONNECT_INITIAL_DELAY_MS,
  max: RECONNECT_MAX_DELAY_MS,
  multiplier: RECONNECT_BACKOFF_MULTIPLIER,
};

interface PeerConnection {
  id: string;
  rtc: RTCPeerConnection | null;
  channel: RTCDataChannel | null;
  isOpen: boolean;
  pendingCandidates: RTCIceCandidateInit[];
  attempts: number;
  timeout: number | null;
}

/** What peers last saved in this room */
export interface SavedState {
  saved?: string;
  /** The last turn it has */
  savedOrder?: { clock: number; by: string };
  /** Which way up it was left, for whoever reads it to check */
  savedView?: unknown;
}

/** Totals for everyone who's ever been in this room */
export interface RoomCounts {
  turns: number;
  solves: number;
}

export interface SaveData {
  data: string;
  clock: number;
  by: string;
  view?: unknown;
  /** How many turns we've made since the last save that was sent */
  turns: number;
}

/** Signaling messages from server */
interface WelcomeMessage extends SavedState {
  type: "welcome";
  peerId: string;
  peers: string[];
  time: number;
  counts?: RoomCounts;
  iceServers?: RTCIceServer[];
}

interface PeerEventMessage {
  type: "peer-joined" | "peer-left";
  peerId: string;
}

interface SignalMessage {
  type: "offer" | "answer" | "ice";
  from: string;
  sdp?: string;
  candidate?: RTCIceCandidateInit;
}

interface SavedMessage extends SavedState {
  type: "saved";
}

interface CountsMessage {
  type: "counts";
  counts: RoomCounts;
}

type ServerMessage = WelcomeMessage | CountsMessage | SavedMessage | PeerEventMessage | SignalMessage;

export interface SignalingTransportOptions {
  /** Room to join (default: SYNC_ROOM_ID) */
  roomId?: string;
  /** Max reconnect attempts (default: never gives up) */
  maxReconnectAttempts?: number;
  /** Reconnect backoff config */
  reconnectBackoff?: {
    initial: number;
    max: number;
    multiplier: number;
  };
}

export class SignalingTransport implements ITransport {
  readonly type = "webrtc" as const;

  private ws: WebSocket | null = null;
  private peers = new Map<string, PeerConnection>();
  private myPeerId: string | null = null;
  private iceServers = DEFAULT_ICE_SERVERS;
  private signalingUrl: string | null = null;
  private _state: TransportState = "disconnected";
  private intentionalDisconnect = false;
  private isConnecting = false;
  private connectingSince = 0;
  private reconnectAttempt = 0;
  private reconnectTimeout: number | null = null;
  private autoReconnect = true;

  private options: Required<SignalingTransportOptions>;

  // --- ITransport Callbacks ---
  onReceive: ((peerId: string, data: ArrayBuffer) => void) | null = null;
  onPeerReachable: ((peerId: string, isLocal: boolean) => void) | null = null;
  onPeerUnreachable: ((peerId: string) => void) | null = null;
  onStateChange: ((state: TransportState) => void) | null = null;
  /** Joined the room, before connecting to anyone in it */
  onWelcome: ((welcome: WelcomeMessage) => void) | null = null;
  /** The server has something newer than we do */
  onSaved: ((saved: SavedState) => void) | null = null;
  onCounts: ((counts: RoomCounts) => void) | null = null;

  constructor(options: SignalingTransportOptions = {}) {
    this.options = {
      roomId: options.roomId ?? SYNC_ROOM_ID,
      maxReconnectAttempts: options.maxReconnectAttempts ?? Infinity,
      reconnectBackoff: options.reconnectBackoff ?? DEFAULT_RECONNECT_BACKOFF,
    };
  }

  get state(): TransportState {
    return this._state;
  }

  get isSupported(): boolean {
    return typeof WebSocket !== "undefined";
  }

  getLocalId(): string {
    return this.myPeerId ?? "";
  }

  async connect(config: TransportConfig = {}): Promise<void> {
    const { signalingUrl, autoReconnect } = config;

    if (this.isConnecting || this._state === "connected") {
      return;
    }

    this.isConnecting = true;
    this.intentionalDisconnect = false;
    this.autoReconnect = autoReconnect ?? true;
    this.signalingUrl = signalingUrl ?? null;

    try {
      this.cleanup();
      window.addEventListener("online", this.handleOnline);
      document.addEventListener("visibilitychange", this.handleVisible);
      this.setState("connecting");
      await this.connectWebSocket();
    } finally {
      this.isConnecting = false;
    }
  }

  private async connectWebSocket(): Promise<void> {
    const wsBase = getWsUrl(this.signalingUrl ?? undefined);

    this.connectingSince = Date.now();

    return new Promise((resolve, reject) => {
      const ws = new WebSocket(
        `${wsBase}/api/signal/ws?roomId=${encodeURIComponent(this.options.roomId)}`,
      );
      ws.binaryType = "arraybuffer";
      this.ws = ws;

      ws.onopen = () => {
        // Wait for welcome message to complete connection
      };

      ws.onmessage = async (event) => {
        if (this.ws !== ws) return;
        await this.handleWebSocketMessage(event, resolve);
      };

      ws.onclose = () => {
        // Does nothing if it had connected
        reject(new Error("WebSocket closed before connecting"));
        if (this.ws !== ws) return;

        this.ws = null;

        this.removeAllPeers();

        if (!this.intentionalDisconnect) {
          this.setState("disconnected");
          if (this.autoReconnect) {
            this.attemptReconnect();
          }
        }
      };

      ws.onerror = () => {
        reject(new Error("WebSocket connection failed"));
      };
    });
  }

  private async handleWebSocketMessage(
    event: MessageEvent,
    resolveConnect?: () => void,
  ): Promise<void> {
    if (typeof event.data !== "string") {
      return;
    }

    let msg: ServerMessage;
    try {
      msg = JSON.parse(event.data) as ServerMessage;
    } catch (err) {
      log.debug("Failed to parse server message", { error: err });
      return;
    }

    if (msg.type === "welcome") {
      const { peerId, peers, iceServers } = msg;
      log.debug("Received welcome", { peerId, peers });
      this.myPeerId = peerId;
      this.iceServers = iceServers ?? DEFAULT_ICE_SERVERS;
      this.reconnectAttempt = 0;
      setServerTime(msg.time, this.connectingSince);
      this.setState("connected");
      this.onWelcome?.(msg);
      if (msg.counts) this.onCounts?.(msg.counts);
      for (const remotePeerId of peers) this.addPeer(remotePeerId);
      resolveConnect?.();
    } else if (msg.type === "saved") {
      this.onSaved?.(msg);
    } else if (msg.type === "counts") {
      this.onCounts?.(msg.counts);
    } else if (msg.type === "peer-joined") {
      this.addPeer(msg.peerId);
    } else if (msg.type === "peer-left") {
      const { peerId } = msg;
      this.removePeer(peerId);
    } else if (
      msg.type === "offer" ||
      msg.type === "answer" ||
      msg.type === "ice"
    ) {
      await this.handleSignal(msg);
    }
  }

  private addPeer(id: string): PeerConnection {
    const peer: PeerConnection = {
      id,
      rtc: null,
      channel: null,
      isOpen: false,
      pendingCandidates: [],
      attempts: 0,
      timeout: null,
    };
    this.peers.set(id, peer);
    if (this.isInitiator(peer)) void this.sendOffer(peer);
    return peer;
  }

  /** The lower ID sends the offer, so both sides don't do it at once */
  private isInitiator(peer: PeerConnection): boolean {
    return this.myPeerId !== null && this.myPeerId < peer.id;
  }

  private removePeer(peerId: string): void {
    const peer = this.peers.get(peerId);
    if (!peer) return;
    this.peers.delete(peerId);
    this.closeConnection(peer);
  }

  private removeAllPeers(): void {
    for (const peerId of [...this.peers.keys()]) this.removePeer(peerId);
  }

  private closeConnection(peer: PeerConnection): void {
    if (peer.timeout) clearTimeout(peer.timeout);
    peer.timeout = null;
    const { rtc, channel, isOpen } = peer;
    peer.rtc = null;
    peer.channel = null;
    peer.isOpen = false;
    peer.pendingCandidates = [];
    channel?.close();
    rtc?.close();
    if (isOpen) this.onPeerUnreachable?.(peer.id);
  }

  private handleConnectionLost(peer: PeerConnection): void {
    rtcLog.debug("Connection lost", { peerId: peer.id });
    this.closeConnection(peer);
    if (!this.isInitiator(peer) || peer.attempts >= WEBRTC_MAX_ATTEMPTS) return;
    // If they left, the server tells us before this fires and removePeer cancels it
    peer.timeout = window.setTimeout(
      () => void this.sendOffer(peer),
      WEBRTC_RETRY_DELAY_MS,
    );
  }

  private async sendOffer(peer: PeerConnection): Promise<void> {
    peer.attempts++;
    try {
      const rtc = this.createConnection(peer);
      this.setupChannel(peer, rtc, rtc.createDataChannel("data"));
      peer.timeout = window.setTimeout(
        () => this.handleConnectionLost(peer),
        WEBRTC_CONNECTION_TIMEOUT_MS,
      );
      const offer = await rtc.createOffer();
      await rtc.setLocalDescription(offer);
      this.sendSignal("offer", peer.id, { sdp: offer.sdp });
    } catch (err) {
      rtcLog.debug("Failed to send offer", { peerId: peer.id, error: err });
    }
  }

  private createConnection(peer: PeerConnection): RTCPeerConnection {
    this.closeConnection(peer);
    const rtc = new RTCPeerConnection({ iceServers: this.iceServers });
    peer.rtc = rtc;

    rtc.onicecandidate = ({ candidate }) => {
      if (candidate && peer.rtc === rtc) {
        this.sendSignal("ice", peer.id, { candidate: candidate.toJSON() });
      }
    };
    // "disconnected" often recovers by itself, "failed" doesn't
    rtc.onconnectionstatechange = () => {
      if (rtc.connectionState === "failed" && peer.rtc === rtc) {
        this.handleConnectionLost(peer);
      }
    };
    rtc.ondatachannel = ({ channel }) => this.setupChannel(peer, rtc, channel);
    return rtc;
  }

  private setupChannel(
    peer: PeerConnection,
    rtc: RTCPeerConnection,
    channel: RTCDataChannel,
  ): void {
    channel.binaryType = "arraybuffer";
    peer.channel = channel;

    channel.onopen = () => {
      if (peer.rtc !== rtc) return;
      if (peer.timeout) clearTimeout(peer.timeout);
      peer.timeout = null;
      peer.attempts = 0;
      peer.isOpen = true;
      rtcLog.debug("Data channel open", { peerId: peer.id });
      this.onPeerReachable?.(peer.id, false);
    };
    channel.onclose = () => {
      if (peer.rtc === rtc) this.handleConnectionLost(peer);
    };
    channel.onmessage = (event: MessageEvent<ArrayBuffer>) => {
      this.onReceive?.(peer.id, event.data);
    };
  }

  private async handleSignal(signal: SignalMessage): Promise<void> {
    const { type, from, sdp, candidate } = signal;
    const peer = this.peers.get(from) ?? this.addPeer(from);

    try {
      if (type === "offer") {
        const rtc = this.createConnection(peer);
        await rtc.setRemoteDescription({ type, sdp });
        await this.addPendingCandidates(peer, rtc);
        const answer = await rtc.createAnswer();
        await rtc.setLocalDescription(answer);
        this.sendSignal("answer", from, { sdp: answer.sdp });
      } else if (type === "answer" && peer.rtc) {
        const { rtc } = peer;
        await rtc.setRemoteDescription({ type, sdp });
        await this.addPendingCandidates(peer, rtc);
      } else if (type === "ice" && candidate) {
        if (peer.rtc?.remoteDescription) {
          await peer.rtc.addIceCandidate(candidate);
        } else {
          peer.pendingCandidates.push(candidate);
        }
      }
    } catch (err) {
      rtcLog.debug("Failed to handle signal", { type, from, error: err });
    }
  }

  private async addPendingCandidates(
    peer: PeerConnection,
    rtc: RTCPeerConnection,
  ): Promise<void> {
    const candidates = peer.pendingCandidates;
    peer.pendingCandidates = [];
    await Promise.all(candidates.map((c) => rtc.addIceCandidate(c)));
  }

  /** Keep this for whoever joins once everyone has left. Returns whether it could be sent */
  save(data: SaveData): boolean {
    if (this.ws?.readyState !== WebSocket.OPEN) return false;
    this.ws.send(JSON.stringify({ type: "save", ...data }));
    return true;
  }

  private sendSignal(
    type: string,
    to: string,
    payload: Record<string, unknown>,
  ): void {
    if (this.ws?.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ type, to, ...payload }));
    }
  }

  private attemptReconnect(): void {
    if (this.intentionalDisconnect) return;

    if (this.reconnectAttempt >= this.options.maxReconnectAttempts) {
      this.setState("disconnected");
      return;
    }

    // Map internal reconnecting to "connecting" for ITransport
    this.setState("connecting");
    const { initial, max, multiplier } = this.options.reconnectBackoff;
    const delay = Math.min(
      initial * Math.pow(multiplier, this.reconnectAttempt),
      max,
    );
    this.reconnectAttempt++;

    log.debug("Attempting reconnect", {
      attempt: this.reconnectAttempt,
      delay,
    });

    this.reconnectTimeout = window.setTimeout(() => {
      this.reconnectTimeout = null;
      this.reconnect();
    }, delay);
  }

  private reconnect(): void {
    // It tries again by itself if this fails
    this.connect({ signalingUrl: this.signalingUrl ?? undefined }).catch(() => undefined);
  }

  /** Sockets from before we went offline can look open for minutes */
  private handleOnline = (): void => {
    this.reconnectAttempt = 0;
    this.setState("disconnected");
    this.reconnect();
  };

  private handleVisible = (): void => {
    if (document.visibilityState !== "visible" || this.reconnectTimeout === null) return;
    this.reconnectAttempt = 0;
    this.reconnect();
  };

  async disconnect(): Promise<void> {
    this.intentionalDisconnect = true;
    window.removeEventListener("online", this.handleOnline);
    document.removeEventListener("visibilitychange", this.handleVisible);
    this.cleanup();
    this.setState("disconnected");
  }

  private cleanup(): void {
    if (this.reconnectTimeout) {
      clearTimeout(this.reconnectTimeout);
      this.reconnectTimeout = null;
    }

    this.removeAllPeers();

    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }

    this.myPeerId = null;
  }

  broadcast(data: ArrayBuffer): void {
    for (const peerId of this.peers.keys()) this.send(peerId, data);
  }

  send(peerId: string, data: ArrayBuffer): void {
    const channel = this.peers.get(peerId)?.channel;
    if (channel?.readyState === "open") channel.send(data);
  }

  private setState(state: TransportState): void {
    if (this._state !== state) {
      log.debug("State change", { from: this._state, to: state });
      this._state = state;
      this.onStateChange?.(state);
    }
  }
}
