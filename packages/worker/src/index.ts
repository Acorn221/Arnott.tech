import { fetchRequestHandler } from "@trpc/server/adapters/fetch";
import { appRouter, type TRPCContext } from "@arnott/api";

import { createCubePreview, isCubeState } from "./cube-preview";
import type { SignalingRoom } from "./SignalingRoom";

// Export Durable Object class for Cloudflare
export { SignalingRoom } from "./SignalingRoom";

interface Env {
  SIGNALING_ROOM: DurableObjectNamespace<SignalingRoom>;
  ASSETS?: Fetcher; // Only available in production
}

/** Anything else would be a room that nobody needs, but still costs money */
const ROOMS = ["cube", "spinner"];

/**
 * Create tRPC context for each request
 */
function createContext(): TRPCContext {
  return {};
}

const PREVIEW_HEADERS = { "Content-Type": "image/jpeg", "Cache-Control": "public, max-age=60" };

/** The picture for links to the site, with the cube how everyone last left it */
const getCubePreview = async (request: Request, env: Env, ctx: ExecutionContext) => {
  const url = new URL("/api/preview/cube.jpg", request.url);
  const cached = await caches.default.match(url);
  // Cloudflare changes how long to keep it for, on what comes out of the cache
  if (cached) return new Response(cached.body, { headers: PREVIEW_HEADERS });

  try {
    const room = env.SIGNALING_ROOM.get(env.SIGNALING_ROOM.idFromName("cube"));
    const state = await room.getSaved();
    if (!isCubeState(state)) throw new Error("No cube has been saved");
    const response = new Response(createCubePreview(state), { headers: PREVIEW_HEADERS });
    ctx.waitUntil(caches.default.put(url, response.clone()));
    return response;
  } catch (error) {
    console.error("Failed to create the cube preview:", error);
    return Response.redirect(new URL("/preview.jpg", request.url).href, 302);
  }
};

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);

    // Handle WebSocket signaling via Durable Object
    if (url.pathname === "/api/signal/ws") {
      const roomId = url.searchParams.get("roomId") ?? "";
      if (!ROOMS.includes(roomId)) return new Response("No such room", { status: 404 });
      const id = env.SIGNALING_ROOM.idFromName(roomId);
      return env.SIGNALING_ROOM.get(id).fetch(request);
    }

    if (url.pathname === "/api/preview/cube.jpg") return getCubePreview(request, env, ctx);

    // Handle tRPC requests
    if (url.pathname.startsWith("/api/trpc")) {
      return fetchRequestHandler({
        endpoint: "/api/trpc",
        req: request,
        router: appRouter,
        createContext,
      });
    }

    // Serve static assets for everything else (only in production)
    if (env.ASSETS) {
      return env.ASSETS.fetch(request);
    }

    // In local dev, return 404 for non-API routes (Vite serves the frontend)
    return new Response("Not found", { status: 404 });
  },
};
