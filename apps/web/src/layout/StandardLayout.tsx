import { useEffect } from "react";
import {
  NavigationType,
  Outlet,
  useLocation,
  useNavigationType,
} from "react-router";

import { Cube } from "./Cube";
import { Header } from "./Header";

export const StandardLayout = () => {
  const { pathname } = useLocation();
  const navigationType = useNavigationType();

  useEffect(() => {
    if (navigationType !== NavigationType.Pop) window.scrollTo(0, 0);
  }, [pathname, navigationType]);

  return (
    <>
      <Cube />
      {/* Lets you grab the cube through the gaps between the words */}
      <div className="pointer-events-none relative z-10 px-5 pb-16 pt-5 md:px-[clamp(20px,4vw,60px)] md:pt-[clamp(20px,3.2vw,44px)]">
        <Header />
        <main
          key={pathname}
          className="motion-safe:animate-page mt-8 md:mt-[clamp(36px,13vh,130px)] [&>*:not(.pointer-events-none)]:pointer-events-auto">
          <Outlet />
        </main>
      </div>
    </>
  );
};
