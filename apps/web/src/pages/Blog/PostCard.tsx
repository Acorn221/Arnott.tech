import { Link } from "react-router";

const covers = import.meta.glob<string>("/src/content/blog/covers/*.webp", {
  query: "?url",
  import: "default",
  eager: true,
});

interface PostCardProps {
  title: string;
  description: string;
  publishedAt: Date;
  href: string;
  isFeatured?: boolean;
}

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
  isFeatured = false,
}: PostCardProps) => {
  const slug = href.split("/").filter(Boolean).pop();
  const cover = covers[`/src/content/blog/covers/${slug}.webp`];
  const isLocal = href.startsWith("/");

  const className = `group flex flex-col overflow-hidden rounded-2xl bg-zinc-900 text-left ring-1 ring-white/10 transition hover:ring-white/40 focus-visible:ring-2 focus-visible:ring-white ${
    isFeatured ? "md:col-span-2 lg:col-span-3 lg:flex-row" : ""
  }`;

  const content = (
    <>
      {cover && (
        <div
          className={`aspect-video shrink-0 overflow-hidden bg-zinc-800 ${isFeatured ? "lg:w-3/5" : ""}`}
        >
          <img
            src={cover}
            alt=""
            loading={isFeatured ? "eager" : "lazy"}
            className="h-full w-full object-cover object-[50%_25%] transition-transform duration-500 group-hover:scale-105 motion-reduce:transform-none"
          />
        </div>
      )}
      <div
        className={`flex flex-1 flex-col gap-3 p-5 ${isFeatured ? "lg:justify-center lg:p-10" : ""}`}
      >
        <h2
          className={`font-bold leading-snug ${isFeatured ? "text-2xl lg:text-4xl" : "text-xl"}`}
        >
          {title}
        </h2>
        <p
          className={`text-zinc-400 ${isFeatured ? "line-clamp-4 lg:text-lg" : cover ? "line-clamp-2" : "line-clamp-[8]"}`}
        >
          {description}
        </p>
        <div
          className={`flex justify-between gap-4 text-sm text-zinc-500 ${isFeatured ? "" : "mt-auto pt-1"}`}
        >
          <time dateTime={publishedAt.toISOString()}>
            {formatDate(publishedAt)}
          </time>
          {!isLocal && <span>{new URL(href).hostname} ↗</span>}
        </div>
      </div>
    </>
  );

  return isLocal ? (
    <Link to={href} className={className}>
      {content}
    </Link>
  ) : (
    <a href={href} target="_blank" rel="noopener" className={className}>
      {content}
    </a>
  );
};
