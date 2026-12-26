import type { ReactNode } from "react";
import { Link } from "react-router";

/** A thin line above each one */
export const List = ({ children }: { children: ReactNode }) => (
  <ul className="max-w-[560px]">{children}</ul>
);

interface ListItemProps {
  title: string;
  note: string;
  href: string;
}

export const ListItem = ({ title, note, href }: ListItemProps) => {
  const className = "link after:absolute after:inset-0";
  return (
    <li className="relative border-t border-line py-3">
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
