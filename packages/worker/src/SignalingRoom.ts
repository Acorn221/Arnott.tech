import { DurableObject } from "cloudflare:workers";

import { isAfter, MAX_CLOCK_JUMP, type Order } from "../../../apps/web/src/components/RubiksCube/cube-log";
import { getTwist, isState, untwist } from "../../../apps/web/src/components/RubiksCube/twist";

interface IceCandidate {
  candidate?: string;
  sdpMid?: string | null;
  sdpMLineIndex?: number | null;
  usernameFragment?: string | null;
}

interface Signal {
  type: "offer" | "answer" | "ice";
  to: string;
  from?: string;
  sdp?: string;
  candidate?: IceCandidate;
}

interface Env {
  SIGNALING_ROOM: DurableObjectNamespace;
  TURN_KEY_ID?: string;
  TURN_KEY_API_TOKEN?: string;
}

interface SaveMessage {
  type: "save";
  data?: unknown;
  clock?: unknown;
  by?: unknown;
}

/** A cube, and the last turn it has */
interface Saved extends Order {
  state: string;
}

const MAX_NAME_LENGTH = 64;
/** How often to store what peers save, in case this restarts */
const STORE_DELAY_MS = 5000;
/** How long a twisted corner stays before we twist it back */
const TWIST_MS = 60 * 60 * 1000;
const TURN_TTL_SECONDS = 24 * 60 * 60;

/**
 * SignalingRoom Durable Object
 * Using standard WebSocket API (not hibernation) for local dev compatibility.
 */
export class SignalingRoom extends DurableObject<Env> {
  private sessions: Map<string, { ws: WebSocket; peerId: string }> = new Map();
  private saved: Saved | undefined;
  private storeTimer: ReturnType<typeof setTimeout> | undefined;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    void ctx.blockConcurrencyWhile(async () => {
      // It used to only be the cube
      const stored = await ctx.storage.get<Saved | string>("saved");
      const saved = typeof stored === "string" ? { state: stored, clock: 0, by: "" } : stored;
      if (!saved || !isState(saved.state)) return;
      this.saved = saved;
      if (getTwist(saved.state) !== 0 && (await ctx.storage.getAlarm()) === null) {
        await ctx.storage.setAlarm(Date.now() + TWIST_MS);
      }
    });
  }

  /** What peers last saved */
  getSaved(): string | undefined {
    return this.saved?.state;
  }

  /** Someone twisted a corner an hour ago, so twist it back */
  async alarm(): Promise<void> {
    if (!this.saved || getTwist(this.saved.state) === 0) return;
    this.saved = { state: untwist(this.saved.state), clock: this.saved.clock + 1, by: "" };
    await this.ctx.storage.put("saved", this.saved);
    this.broadcast(this.getSavedMessage());
  }

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);

    // Only handle WebSocket upgrades
    if (request.headers.get("Upgrade") !== "websocket") {
      return new Response("Expected WebSocket upgrade", { status: 400 });
    }

    const roomId = url.searchParams.get("roomId") || "default";
    const peerId = crypto.randomUUID().slice(0, 8);

    // Fetch this first, as other peers can join while we wait
    const iceServers = await this.getIceServers();

    // Get existing peer list BEFORE adding new peer
    const existingPeers = [...this.sessions.keys()];

    console.log(`[SignalingRoom] New connection: roomId=${roomId}, peerId=${peerId}, existingPeers=[${existingPeers.join(", ")}]`);

    // Create WebSocket pair
    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);

    // Accept the WebSocket (standard API, not hibernation)
    server.accept();

    // Track session
    this.sessions.set(peerId, { ws: server, peerId });

    // New peer connected

    // Set up message handler
    server.addEventListener("message", (event) => {
      this.handleMessage(peerId, event.data as string | ArrayBuffer);
    });

    // Set up close handler
    server.addEventListener("close", () => {
      this.sessions.delete(peerId);
      this.broadcast({ type: "peer-left", peerId }, peerId);
      this.storeIfEmpty();
    });

    // Set up error handler
    server.addEventListener("error", () => {
      this.sessions.delete(peerId);
      this.storeIfEmpty();
    });

    // Send welcome message
    const welcomeMsg = { peerId, peers: existingPeers, iceServers, ...this.getSavedMessage(), type: "welcome", time: Date.now() };
    server.send(JSON.stringify(welcomeMsg));

    // Notify existing peers
    console.log(`[SignalingRoom] Broadcasting peer-joined to ${this.sessions.size - 1} peers`);
    this.broadcast({ type: "peer-joined", peerId }, peerId);

    return new Response(null, { status: 101, webSocket: client });
  }

  private getSavedMessage() {
    if (!this.saved) return { type: "saved" };
    const { state, clock, by } = this.saved;
    return { type: "saved", saved: state, savedOrder: { clock, by } };
  }

  private store(): void {
    if (this.storeTimer) clearTimeout(this.storeTimer);
    this.storeTimer = undefined;
    if (this.saved) void this.ctx.storage.put("saved", this.saved);
  }

  private storeIfEmpty(): void {
    if (this.sessions.size === 0) this.store();
  }

  /** Keep a cube, unless we have a newer one */
  private save(fromPeerId: string, { data, clock, by }: SaveMessage): void {
    if (typeof clock !== "number" || !Number.isSafeInteger(clock) || clock < 0) return;
    if (typeof by !== "string" || by.length > MAX_NAME_LENGTH) return;
    if (clock > (this.saved?.clock ?? 0) + MAX_CLOCK_JUMP || !isState(data)) return;

    const next = { state: data, clock, by };
    if (this.saved && !isAfter(next, this.saved)) {
      // They've missed something, maybe because they can't connect to anyone else
      if (isAfter(this.saved, next)) this.sendTo(fromPeerId, this.getSavedMessage());
      return;
    }
    const wasTwisted = this.saved !== undefined && getTwist(this.saved.state) !== 0;
    const isTwisted = getTwist(data) !== 0;
    this.saved = next;
    this.storeTimer ??= setTimeout(() => this.store(), STORE_DELAY_MS);

    if (isTwisted && !wasTwisted) {
      this.store();
      void this.ctx.storage.setAlarm(Date.now() + TWIST_MS);
      this.sendTo(fromPeerId, {
        type: "twisted",
        message: "You twisted a corner, you wanker. Everyone's stuck with it for an hour.",
      });
      this.broadcast(this.getSavedMessage());
    } else if (wasTwisted && !isTwisted) {
      void this.ctx.storage.deleteAlarm();
    }
  }

  /** Without TURN keys (local dev), clients use STUN only */
  private async getIceServers(): Promise<unknown> {
    // Values pasted into the dashboard can end in a line break
    const keyId = this.env.TURN_KEY_ID?.trim();
    const token = this.env.TURN_KEY_API_TOKEN?.trim();
    if (!keyId || !token) return undefined;

    try {
      const response = await fetch(
        `https://rtc.live.cloudflare.com/v1/turn/keys/${keyId}/credentials/generate-ice-servers`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ ttl: TURN_TTL_SECONDS }),
          signal: AbortSignal.timeout(3000),
        },
      );
      if (!response.ok) throw new Error(`TURN API returned ${response.status}`);
      return (await response.json<{ iceServers: unknown }>()).iceServers;
    } catch (error) {
      console.error("[SignalingRoom] Failed to get TURN credentials:", error);
      return undefined;
    }
  }

  private handleMessage(fromPeerId: string, data: string | ArrayBuffer): void {
    if (typeof data !== "string") return;

    // JSON = signaling, route to specific peer
    let msg: Signal | { type: string };
    try {
      msg = JSON.parse(data);
    } catch {
      return;
    }

    if (msg.type === "save") {
      this.save(fromPeerId, msg as SaveMessage);
      return;
    }

    // Relay signaling messages
    if (msg.type === "offer" || msg.type === "answer" || msg.type === "ice") {
      const signal = msg as Signal;
      const target = this.sessions.get(signal.to);

      if (target) {
        target.ws.send(JSON.stringify({
          type: signal.type,
          from: fromPeerId,
          sdp: signal.sdp,
          candidate: signal.candidate,
        }));
      }
    }
  }

  private sendTo(peerId: string, msg: unknown): void {
    this.sessions.get(peerId)?.ws.send(JSON.stringify(msg));
  }

  private broadcast(msg: unknown, excludePeerId?: string): void {
    const json = JSON.stringify(msg);
    for (const [peerId, session] of this.sessions) {
      if (peerId !== excludePeerId) {
        try {
          session.ws.send(json);
        } catch {
          // Ignore send errors
        }
      }
    }
  }
}
