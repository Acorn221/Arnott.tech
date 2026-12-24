import { TRPCError } from "@trpc/server";
import { z } from "zod";

import { parseBlogFeed } from "../blog-feed.js";
import { publicProcedure, router } from "../trpc.js";

const FEED_URL = "https://amibeingpwned.com/feed.xml";

export const blogRouter = router({
  latest: publicProcedure
    .input(z.object({ limit: z.number().int().min(1).max(50) }))
    .query(async ({ input }) => {
      const response = await fetch(FEED_URL);
      if (!response.ok) {
        throw new TRPCError({
          code: "BAD_GATEWAY",
          message: `Blog feed returned ${response.status}`,
        });
      }
      return parseBlogFeed(await response.text()).slice(0, input.limit);
    }),
});
