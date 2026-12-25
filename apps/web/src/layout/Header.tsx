import { AiFillGithub, AiFillLinkedin } from "react-icons/ai";
import { MdEmail } from "react-icons/md";
import { NavLink } from "react-router";

import { GITHUB_URL, LINKEDIN_URL } from "@/misc/links";
import { getEmail } from "@/pages/Home/util/misc";

const pages = [
  { to: "/", label: "Home" },
  { to: "/blog", label: "Blog" },
  { to: "/talks", label: "Talks" },
];

const socials = [
  { href: GITHUB_URL, label: "GitHub", Icon: AiFillGithub },
  { href: LINKEDIN_URL, label: "LinkedIn", Icon: AiFillLinkedin },
];

const iconClass = "p-2 rounded-lg hover:bg-zinc-700/75 transition-colors";

export const Header = () => (
  <header className="sticky top-0 z-40 h-14 bg-zinc-900/90 backdrop-blur-sm border-b border-zinc-600/50 text-white">
    <div className="max-w-[1280px] h-full mx-auto px-4 flex items-center justify-between">
      <nav className="flex gap-4 text-lg sm:gap-6">
        {pages.map(({ to, label }) => (
          <NavLink
            key={to}
            to={to}
            className={({ isActive }) =>
              isActive ? "font-bold" : "text-zinc-300 hover:text-white"
            }
          >
            {label}
          </NavLink>
        ))}
      </nav>
      <div className="flex gap-1">
        {socials.map(({ href, label, Icon }) => (
          <a
            key={label}
            href={href}
            target="_blank"
            rel="noopener"
            aria-label={label}
            title={label}
            className={iconClass}
          >
            <Icon className="h-7 w-7" />
          </a>
        ))}
        <button
          type="button"
          onClick={() => {
            window.location.href = `mailto:${getEmail()}`;
          }}
          aria-label="Email"
          title="Email"
          className={iconClass}
        >
          <MdEmail className="h-7 w-7" />
        </button>
      </div>
    </div>
  </header>
);
