import { GITHUB_URL, LINKEDIN_URL } from "@/misc/links";

import { getEmail } from "./util/misc";

export const Home = () => (
  <div className="pointer-events-none flex flex-col gap-[1.1em] [&>:not([data-cube-gap])]:pointer-events-auto [&>:not([data-cube-gap])]:w-fit">
    <h1 className="sr-only">James Arnott</h1>
    <p>
      I run Bay Area Labs.
      <br />I work on browser security.
    </p>
    <p className="text-quiet">
      I also make extensions, web apps
      <br />
      and things in 3D.
    </p>
    <p className="flex gap-x-6">
      <a href={GITHUB_URL} className="link tap">
        GitHub
      </a>
      <a href={LINKEDIN_URL} className="link tap">
        LinkedIn
      </a>
      <a href={`mailto:${getEmail()}`} className="link tap">
        Email
      </a>
    </p>
    {/* Takes up whatever's left of the page */}
    <div data-cube-gap className="-mx-5 -mb-16 h-[max(320px,calc(100svh-345px))] md:hidden" />
  </div>
);
