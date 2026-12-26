import { getPiece, visibleProjects } from "@/content/work/projects";
import { useTitle } from "@/hooks/useTitle";
import { List, ListItem } from "@/misc/List";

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
          piece={getPiece(project)}
        />
      ))}
      </List>
    </>
  );
};
