import { Link } from "react-router";

import { useTitle } from "@/hooks/useTitle";

export const NotFound = () => {
  useTitle("Not found");

  return (
    <div className="pointer-events-none flex flex-col gap-[1.1em] [&>:not([data-cube-gap])]:pointer-events-auto [&>:not([data-cube-gap])]:w-fit">
      <h1>There's nothing here.</h1>
      <Link to="/" className="link tap">
        Home
      </Link>
      <div data-cube-gap className="-mx-5 h-[340px] md:hidden" />
    </div>
  );
};
