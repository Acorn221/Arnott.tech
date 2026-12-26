import { visibleProjects } from "@/content/work/projects";
import { useTitle } from "@/hooks/useTitle";
import { List, ListItem } from "@/misc/List";

import { LINK_KINDS } from "./links";

export const Work = () => {
  useTitle("Work");

  return (
    <>
      <h1 className="sr-only">Work</h1>
      <List>
      {visibleProjects.map((project) => (
        <ListItem
          key={project.slug}
          title={project.title}
          note={project.summary}
          href={`/work/${project.slug}`}
        >
          {project.links
            .filter(({ label }) => !label)
            .map(({ kind, url }) => {
              const { name, Icon } = LINK_KINDS[kind];
              return (
                <a
                  key={url}
                  href={url}
                  target="_blank"
                  rel="noopener"
                  title={name}
                  aria-label={`${project.title}: ${name}`}
                  className="px-2 py-3 text-quiet hover:text-ink"
                >
                  <Icon aria-hidden />
                </a>
              );
            })}
        </ListItem>
      ))}
      </List>
    </>
  );
};
