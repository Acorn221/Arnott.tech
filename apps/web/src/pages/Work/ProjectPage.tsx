import { Link, useParams } from "react-router";

import { projects, visibleProjects } from "@/content/work/projects";
import { useTitle } from "@/hooks/useTitle";
import { NotFound } from "@/pages/NotFound";

export const ProjectPage = () => {
  const { slug } = useParams();
  const project = projects.find((p) => p.slug === slug);
  useTitle(project?.title);

  if (!project) return <NotFound />;

  const { title, text, links, image } = project;
  const next = visibleProjects[(visibleProjects.indexOf(project) + 1) % visibleProjects.length];

  return (
    <article className="pointer-events-none flex max-w-[480px] flex-col gap-[1.1em] [&>:not([data-cube-gap])]:pointer-events-auto">
      <div data-cube-gap className="h-[230px] md:hidden" />
      <h1>{title}</h1>
      <p>{text}</p>
      <p className="flex flex-wrap gap-x-6">
        {links.map(({ label, url }) => (
          <a key={url} href={url} target="_blank" rel="noopener" className="link tap">
            {label}
          </a>
        ))}
      </p>
      {image && <img key={image.src} src={image.src} alt={image.alt} className="my-4 outline outline-1 -outline-offset-1 outline-line max-h-[340px] max-w-full self-start" />}
      <p className="text-quiet">
        Next:{" "}
        <Link to={`/work/${next.slug}`} className="link tap">
          {next.title}
        </Link>
      </p>
    </article>
  );
};
