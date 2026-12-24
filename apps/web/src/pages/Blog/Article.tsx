import { useEffect, useState } from "react";
import Markdown, { type Components } from "react-markdown";
import { Link, useParams } from "react-router";

import { articles } from "@/content/blog/articles";
import { NotFound } from "@/pages/NotFound";

import { formatDate } from "./PostCard";

const markdown = import.meta.glob<string>("/src/content/blog/*/index.md", {
  query: "?raw",
  import: "default",
});
const images = import.meta.glob<string>(
  "/src/content/blog/*/*.{png,jpg,webp}",
  { query: "?url", import: "default", eager: true },
);

const imageUrl = (slug: string, file: string) =>
  images[`/src/content/blog/${slug}/${file.replace(/^\.\//, "")}`];

const components = (slug: string): Components => ({
  a: ({ href, children }) => (
    <a href={href} target="_blank" rel="noopener">
      {children}
    </a>
  ),
  img: ({ src = "", alt }) => (
    <span className="block my-6 text-center">
      <img
        src={imageUrl(slug, String(src))}
        alt={alt}
        loading="lazy"
        className="mx-auto my-0 max-h-[70vh] rounded-lg"
      />
      <span className="block mt-2 text-sm text-zinc-400">{alt}</span>
    </span>
  ),
});

export const Article = () => {
  const { slug = "" } = useParams();
  const article = articles.find((a) => a.slug === slug);
  const [content, setContent] = useState("");

  useEffect(() => {
    if (!article) return;
    let isCurrent = true;
    document.title = `${article.title} | James Arnott`;
    void markdown[`/src/content/blog/${article.slug}/index.md`]().then(
      (text) => {
        if (isCurrent) setContent(text);
      },
    );
    return () => {
      isCurrent = false;
      document.title = "James Arnott";
    };
  }, [article]);

  if (!article) return <NotFound />;

  return (
    <article
      data-theme="dark"
      className="max-w-3xl mx-auto my-4 p-5 md:p-10 bg-zinc-900/90 text-white md:rounded-2xl">
      <Link to="/blog" className="underline">
        All posts
      </Link>
      <h1 className="text-3xl md:text-4xl font-bold mt-6">{article.title}</h1>
      <time
        dateTime={article.publishedAt.toISOString()}
        className="block my-4 text-zinc-400"
      >
        {formatDate(article.publishedAt)}
      </time>
      {article.header && (
        <img
          src={imageUrl(slug, article.header)}
          alt=""
          className="mx-auto max-h-[60vh] rounded-lg"
        />
      )}
      <div className="prose prose-quoteless prose-p:text-zinc-200 max-w-none mt-6 break-words prose-pre:whitespace-pre-wrap">
        <Markdown components={components(slug)}>{content}</Markdown>
      </div>
    </article>
  );
};
