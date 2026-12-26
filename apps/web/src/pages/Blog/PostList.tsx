import { articles } from "@/content/blog/articles";
import { trpc } from "@/lib/trpc";
import { List, ListItem } from "@/misc/List";

import { formatDate } from "./formatDate";

const localPosts = articles.map(({ slug, ...article }) => ({
  ...article,
  href: `/blog/${slug}`,
}));

export const PostList = () => {
  const { data = [], isPending } = trpc.blog.latest.useQuery(
    { limit: 50 },
    { retry: 1 },
  );

  // Otherwise they'd jump around as the rest arrive
  if (isPending) return null;

  const posts = [
    ...data.map(({ link, ...post }) => ({ ...post, href: link })),
    ...localPosts,
  ].sort((a, b) => b.publishedAt.getTime() - a.publishedAt.getTime());

  return (
    <List>
      {posts.map(({ href, title, publishedAt }, i) => (
        <ListItem
          key={href}
          title={title}
          note={formatDate(publishedAt)}
          href={href}
          piece={i}
        />
      ))}
    </List>
  );
};
