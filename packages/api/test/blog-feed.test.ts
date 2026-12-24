import { describe, expect, it } from "vitest";

import { parseBlogFeed } from "../src/blog-feed.js";

const item = (title: string, date: string, author = "James Arnott", host = "amibeingpwned.com") =>
  `<item><title>${title}</title><link>https://${host}/blog/x</link><pubDate>${date}</pubDate><description>Desc</description><dc:creator>${author}</dc:creator></item>`;
const feed = (...items: string[]) => `<rss><channel>${items.join("")}</channel></rss>`;

describe("parseBlogFeed", () => {
  it("returns posts newest first with entities decoded", () => {
    const posts = parseBlogFeed(
      feed(
        item("Old", "Tue, 24 Mar 2026 00:00:00 GMT"),
        item("The &apos;Toad&apos; &amp; VPN", "Wed, 27 May 2026 00:00:00 GMT"),
      ),
    );
    expect(posts.map((p) => p.title)).toEqual(["The 'Toad' & VPN", "Old"]);
    expect(posts[1].publishedAt).toEqual(new Date("2026-03-24"));
  });

  it("handles a single post and numeric titles", () => {
    expect(parseBlogFeed(feed(item("2026", "Tue, 24 Mar 2026 00:00:00 GMT")))[0].title).toBe("2026");
  });

  it("skips other authors", () => {
    expect(parseBlogFeed(feed(item("A", "Tue, 24 Mar 2026 00:00:00 GMT", "Someone Else")))).toEqual([]);
  });

  it("rejects links to other sites and pages that aren't the feed", () => {
    expect(() =>
      parseBlogFeed(feed(item("A", "Tue, 24 Mar 2026 00:00:00 GMT", "James Arnott", "evil.com"))),
    ).toThrow();
    expect(() => parseBlogFeed("<html><body>Error</body></html>")).toThrow();
  });
});
