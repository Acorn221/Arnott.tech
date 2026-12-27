import { DurableObject } from "cloudflare:workers";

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

const MAX_SAVED_LENGTH = 1000;
const TURN_TTL_SECONDS = 24 * 60 * 60;

/**
 * SignalingRoom Durable Object
 * Using standard WebSocket API (not hibernation) for local dev compatibility.
 */
export class SignalingRoom extends DurableObject<Env> {
  private sessions: Map<string, { ws: WebSocket; peerId: string }> = new Map();
  private saved: string | undefined;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    void ctx.blockConcurrencyWhile(async () => {
      this.saved = await ctx.storage.get<string>("saved");
    });
  }

  /** What peers last saved */
  getSaved(): string | undefined {
    return this.saved;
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
    const welcomeMsg = { type: "welcome", peerId, peers: existingPeers, iceServers, saved: this.saved, time: Date.now() };
    server.send(JSON.stringify(welcomeMsg));

    // Notify existing peers
    console.log(`[SignalingRoom] Broadcasting peer-joined to ${this.sessions.size - 1} peers`);
    this.broadcast({ type: "peer-joined", peerId }, peerId);

    return new Response(null, { status: 101, webSocket: client });
  }

  /** What peers save only needs storing once the last one leaves */
  private storeIfEmpty(): void {
    if (this.sessions.size > 0 || this.saved === undefined) return;
    void this.ctx.storage.put("saved", this.saved);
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
      const { data } = msg as { data?: unknown };
      if (typeof data === "string" && data.length <= MAX_SAVED_LENGTH) this.saved = data;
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

  private broadcast(msg: unknown, excludePeerId: string): void {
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
