import { articles } from "@/content/blog/articles";
import { trpc } from "@/lib/trpc";

import { PostCard } from "./PostCard";

const localPosts = articles.map(({ slug, ...article }) => ({
  ...article,
  href: `/blog/${slug}`,
}));

export const PostGrid = ({ limit }: { limit?: number }) => {
  const { data = [], isPending } = trpc.blog.latest.useQuery(
    { limit: 50 },
    { retry: 1 },
  );

  const posts = [
    ...data.map(({ link, ...post }) => ({ ...post, href: link })),
    ...localPosts,
  ]
    .sort((a, b) => b.publishedAt.getTime() - a.publishedAt.getTime())
    .slice(0, limit);

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
      {isPending
        ? Array.from({ length: limit ?? 12 }, (_, i) => (
            <div
              key={i}
              className="h-56 bg-zinc-800/50 rounded-2xl animate-pulse"
            />
          ))
        : posts.map((post) => <PostCard key={post.href} {...post} />)}
    </div>
  );
};
