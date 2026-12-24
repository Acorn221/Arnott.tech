import { useEffect } from "react";
import { AiFillHeart } from "react-icons/ai";
import {
  NavigationType,
  Outlet,
  useLocation,
  useNavigationType,
} from "react-router";

import { Text } from "@/misc/Text";

import { Header } from "./Header";

const txt = Text.layout.footer;

export const StandardLayout = () => {
  const { pathname } = useLocation();
  const navigationType = useNavigationType();

  useEffect(() => {
    if (navigationType !== NavigationType.Pop) window.scrollTo(0, 0);
  }, [pathname, navigationType]);

  return (
    <div className="flex flex-col min-h-screen justify-between">
      <Header />
      <main className="flex-1">
        <Outlet />
      </main>
      <footer className="sticky top-[100vh]">
        <div className="text-center p-3 bg-gradient-to-r bg-zinc-800/75 outline-4 outline outline-neutral-300  text-white font-semibold z-10">
          {txt.content}
          <AiFillHeart className="fill-red-600 inline align-middle ml-2" />
        </div>
      </footer>
    </div>
  );
};
