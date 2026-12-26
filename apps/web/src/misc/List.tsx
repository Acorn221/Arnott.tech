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
  /** Icons to put on the right */
  children?: ReactNode;
}

export const ListItem = ({ title, note, href, children }: ListItemProps) => {
  const className = "link after:absolute after:inset-0";
  return (
    <li className="relative flex items-center justify-between gap-4 border-t border-line py-3">
      <div>
      {href.startsWith("/") ? (
        <Link to={href} state={{ isFromList: true }} className={className}>
          {title}
        </Link>
      ) : (
        <a href={href} target="_blank" rel="noopener" className={className}>
          {title}
        </a>
      )}
      <span className="block text-quiet">{note}</span>
      </div>
      {/* Above the link that covers the whole row */}
      {children && <div className="relative z-10 -mr-2 flex shrink-0">{children}</div>}
    </li>
  );
};
