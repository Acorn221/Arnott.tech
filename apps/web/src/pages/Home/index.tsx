import { BAY_AREA_LABS_URL, GITHUB_URL, LINKEDIN_URL } from "@/misc/links";

import { CubeCounts } from "./CubeCounts";
import photo from "./james.webp";
import { getEmail } from "./util/misc";

export const Home = () => (
  <div className="pointer-events-none flex flex-col gap-[1.1em] [&>:not([data-cube-gap])]:pointer-events-auto [&>:not([data-cube-gap])]:w-fit">
    <h1 className="sr-only">James Arnott</h1>
    <img src={photo} alt="James Arnott" width={128} height={128} className="h-20 w-20 rounded-full md:h-32 md:w-32" />
    <p>
      @{" "}
      <a href={BAY_AREA_LABS_URL} className="link tap">
        Bay Area Labs
      </a>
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
    <CubeCounts />
    {/* Takes up whatever's left of the page */}
    <div data-cube-gap className="-mx-5 -mb-16 h-[max(320px,calc(100svh-388px))] md:hidden" />
  </div>
);
