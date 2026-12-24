import { XMLParser } from "fast-xml-parser";
import { z } from "zod";

const feedSchema = z.object({
  rss: z.object({
    channel: z.object({
      item: z.array(
        z.object({
          title: z.string(),
          link: z.url({ protocol: /^https$/, hostname: /^amibeingpwned\.com$/ }),
          pubDate: z.coerce.date(),
          description: z.string(),
          "dc:creator": z.string(),
        }),
      ),
    }),
  }),
});

const parser = new XMLParser({
  parseTagValue: false,
  isArray: (name) => name === "item",
});

export const parseBlogFeed = (xml: string) =>
  feedSchema
    .parse(parser.parse(xml))
    .rss.channel.item.filter((item) => item["dc:creator"] === "James Arnott")
    .map(({ title, link, pubDate, description }) => ({
      title,
      link,
      publishedAt: pubDate,
      description,
    }))
    .sort((a, b) => b.publishedAt.getTime() - a.publishedAt.getTime());
