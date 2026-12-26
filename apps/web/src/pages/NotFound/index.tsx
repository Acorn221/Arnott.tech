import { Link } from "react-router";

import { useTitle } from "@/hooks/useTitle";

export const NotFound = () => {
  useTitle("Not found");

  return (
    <div className="flex w-fit flex-col gap-[1.1em]">
      <h1>There's nothing here.</h1>
      <Link to="/" className="link">
        Home
      </Link>
    </div>
  );
};
