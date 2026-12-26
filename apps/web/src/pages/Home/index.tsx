import { GITHUB_URL, LINKEDIN_URL } from "@/misc/links";

import { getEmail } from "./util/misc";

export const Home = () => (
  <div className="flex w-fit flex-col gap-[1.1em]">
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
      <a href={GITHUB_URL} className="link">
        GitHub
      </a>
      <a href={LINKEDIN_URL} className="link">
        LinkedIn
      </a>
      <a href={`mailto:${getEmail()}`} className="link">
        Email
      </a>
    </p>
  </div>
);
