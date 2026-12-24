import { Link } from "react-router";

interface PostCardProps {
  title: string;
  description: string;
  publishedAt: Date;
  href: string;
}

const cardClass =
  "flex flex-col gap-2 p-5 text-left bg-zinc-800/75 hover:bg-zinc-700/75 rounded-2xl transition-colors";

export const formatDate = (date: Date) =>
  date.toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });

export const PostCard = ({
  title,
  description,
  publishedAt,
  href,
}: PostCardProps) => {
  const content = (
    <>
      <time
        dateTime={publishedAt.toISOString()}
        className="text-sm text-zinc-400"
      >
        {formatDate(publishedAt)}
      </time>
      <h3 className="text-xl font-bold">{title}</h3>
      <p className="text-zinc-300 line-clamp-4">{description}</p>
    </>
  );

  return href.startsWith("/") ? (
    <Link to={href} className={cardClass}>
      {content}
    </Link>
  ) : (
    <a href={href} target="_blank" rel="noopener" className={cardClass}>
      {content}
    </a>
  );
};
