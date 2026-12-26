import type { ReactNode } from "react";
import { Link } from "react-router";

/** A thin line above each one, with room on the left for a piece of the cube */
export const List = ({ children }: { children: ReactNode }) => (
  <ul className="max-w-[560px]">{children}</ul>
);

interface ListItemProps {
  title: string;
  note: string;
  href: string;
  /** Which piece of the cube sits beside it */
  piece: number;
}

export const ListItem = ({ title, note, href, piece }: ListItemProps) => {
  const className = "link after:absolute after:inset-0";
  return (
    <li data-piece={piece} className="relative border-t border-line py-3 pl-[58px]">
      {href.startsWith("/") ? (
        <Link to={href} className={className}>
          {title}
        </Link>
      ) : (
        <a href={href} target="_blank" rel="noopener" className={className}>
          {title}
        </a>
      )}
      <span className="block text-quiet">{note}</span>
    </li>
  );
};
