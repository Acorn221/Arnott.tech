import { NavLink } from "react-router";

const pages = [
  { to: "/work", label: "Work" },
  { to: "/blog", label: "Writing" },
  { to: "/talks", label: "Talks" },
  { to: "/spinner", label: "Spinner" },
];

const getClass = ({ isActive }: { isActive: boolean }) =>
  `flex min-h-11 items-center hover:text-ink ${isActive ? "text-ink" : "text-quiet"}`;

export const Header = () => (
  <header className="relative z-20 flex flex-wrap gap-x-11 [&_a]:pointer-events-auto">
    <NavLink to="/" className={getClass}>
      James Arnott
    </NavLink>
    <nav aria-label="Pages" className="flex gap-x-5 md:gap-x-7">
      {pages.map(({ to, label }) => (
        <NavLink key={to} to={to} className={getClass}>
          {label}
        </NavLink>
      ))}
    </nav>
  </header>
);
