import { useEffect, useState } from "react";
import Markdown, { type Components } from "react-markdown";
import { Link, useParams } from "react-router";

import { articles } from "@/content/blog/articles";
import { useTitle } from "@/hooks/useTitle";
import { BackLink } from "@/misc/BackLink";
import { NotFound } from "@/pages/NotFound";

import { formatDate } from "./formatDate";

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
        className="mx-auto my-0 max-h-[70vh]"
      />
      <span className="block mt-2 text-quiet">{alt}</span>
    </span>
  ),
});

export const Article = () => {
  const { slug = "" } = useParams();
  const article = articles.find((a) => a.slug === slug);
  const [content, setContent] = useState("");
  useTitle(article?.title);

  useEffect(() => {
    if (!article) return;
    let isCurrent = true;
    void markdown[`/src/content/blog/${article.slug}/index.md`]().then(
      (text) => {
        if (isCurrent) setContent(text);
      },
    );
    return () => {
      isCurrent = false;
    };
  }, [article]);

  if (!article) return <NotFound />;

  return (
    <article className="max-w-[640px]">
      <BackLink to="/blog">Writing</BackLink>
      <h1 className="mt-[1.1em]">{article.title}</h1>
      <time dateTime={article.publishedAt.toISOString()} className="text-quiet">
        {formatDate(article.publishedAt)}
      </time>
      {article.header && (
        <img
          src={imageUrl(slug, article.header)}
          alt=""
          className="mt-8 max-h-[60vh]"
        />
      )}
      <div className="prose-page prose prose-quoteless mt-8 max-w-none break-words text-[1em] leading-normal prose-headings:text-[1em] prose-headings:font-semibold prose-headings:leading-normal prose-pre:whitespace-pre-wrap">
        <Markdown components={components(slug)}>{content}</Markdown>
      </div>
      <Link to="/blog" className="link mt-8 inline-block">
        More writing
      </Link>
    </article>
  );
};
