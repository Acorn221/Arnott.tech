import { Link, useParams } from "react-router";

import { projects, visibleProjects } from "@/content/work/projects";
import { useTitle } from "@/hooks/useTitle";
import { BackLink } from "@/misc/BackLink";
import { NotFound } from "@/pages/NotFound";

import { LINK_KINDS } from "./links";

export const ProjectPage = () => {
  const { slug } = useParams();
  const project = projects.find((p) => p.slug === slug);
  useTitle(project?.title);

  if (!project) return <NotFound />;

  const { title, text, links, image } = project;
  const next = visibleProjects[(visibleProjects.indexOf(project) + 1) % visibleProjects.length];

  return (
    <article className="flex max-w-[480px] flex-col gap-[1.1em]">
      <BackLink to="/work">Work</BackLink>
      <h1>{title}</h1>
      <p>{text}</p>
      <p className="flex flex-wrap gap-x-6">
        {links.map(({ kind, label, url }) => {
          const { name, Icon } = LINK_KINDS[kind];
          return (
            <a key={url} href={url} target="_blank" rel="noopener" className="link tap">
              <Icon aria-hidden className="mr-2 inline-block align-[-0.125em] text-quiet" />
              {label ?? name}
            </a>
          );
        })}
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
