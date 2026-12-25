export interface Article {
  slug: string;
  title: string;
  description: string;
  publishedAt: Date;
  header?: string;
}

export const articles: Article[] = [
  {
    slug: "how-i-became-the-most-liked-man-on-tinder",
    title: "How I became the most liked man on Tinder (for a day)",
    description:
      "An April Fools prank through my own Chrome extension, 1,289 likes in a day, and an article in The Sun.",
    publishedAt: new Date("2024-04-08"),
    header: "1712601130190.png",
  },
  {
    slug: "finding-my-first-vulnerability",
    title: "Finding My First Vulnerability",
    description:
      "How a stored XSS in my school's learning platform got the head of IT to call me \"the dankest memer ever\" 152 times.",
    publishedAt: new Date("2024-01-23"),
    header: "header.png",
  },
  {
    slug: "future-proofing-browser-extensions",
    title: "Future-Proof Your Browser Extensions: Smart Monitoring and Debugging Techniques",
    description:
      "Ways to find out that your browser extension has broken before your users tell you, and to fix it faster.",
    publishedAt: new Date("2023-12-22"),
    header: "1703252553256.jpg",
  },
  {
    slug: "why-your-cws-analytics-may-be-misleading",
    title: "Why Your Chrome Web Store Analytics May Be Misleading, and How to Counter It",
    description:
      "My weekly user count jumped between 4,500 and 60,000. Why Chrome Web Store numbers can be wrong, and how to track users yourself.",
    publishedAt: new Date("2023-11-24"),
    header: "1700849464298.png",
  },
  {
    slug: "why-omegle-failed",
    title: "Why Omegle Failed - From a Technical Point of View",
    description:
      "Omegle trusted the client to report its own nudity checks. How that worked, why it was easy to bypass, and a more robust design.",
    publishedAt: new Date("2023-11-10"),
    header: "1699622596505.png",
  },
  {
    slug: "countering-romance-scams-on-tinder",
    title: "Countering Romance Scams On Tinder",
    description:
      "How LighterFuel gives Tinder users the metadata to spot romance scams, and why generative AI will make that harder.",
    publishedAt: new Date("2023-03-24"),
    header: "1679672478370.png",
  },
];
