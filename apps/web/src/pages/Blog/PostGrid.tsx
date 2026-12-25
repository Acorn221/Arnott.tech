import { articles } from "@/content/blog/articles";
import { trpc } from "@/lib/trpc";

import { PostCard } from "./PostCard";

const localPosts = articles.map(({ slug, ...article }) => ({
  ...article,
  href: `/blog/${slug}`,
}));

export const PostGrid = () => {
  const { data = [], isPending } = trpc.blog.latest.useQuery(
    { limit: 50 },
    { retry: 1 },
  );

  const posts = [
    ...data.map(({ link, ...post }) => ({ ...post, href: link })),
    ...localPosts,
  ].sort((a, b) => b.publishedAt.getTime() - a.publishedAt.getTime());

  return (
    <div className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3">
      {isPending
        ? Array.from({ length: 7 }, (_, i) => (
            <div
              key={i}
              className={`animate-pulse rounded-2xl bg-zinc-900 ${i === 0 ? "h-[26rem] md:col-span-2 lg:col-span-3" : "h-96"}`}
            />
          ))
        : posts.map((post, i) => (
            <PostCard key={post.href} {...post} isFeatured={i === 0} />
          ))}
    </div>
  );
};
