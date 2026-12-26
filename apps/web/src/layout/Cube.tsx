import { lazy, Suspense, useState, useSyncExternalStore } from "react";
import { matchPath, useLocation } from "react-router";

import { ErrorBoundary } from "@/components/ErrorBoundary";
import type { Mode } from "@/components/RubiksCube/piece-pose";

const RubiksCube = lazy(() =>
  import("@/components/RubiksCube").then((m) => ({ default: m.RubiksCube })),
);

/** Narrower than this and it would be behind the words, on pages with more of them */
const wide = window.matchMedia("(min-width: 1000px)");
const onResize = (callback: () => void) => {
  wide.addEventListener("change", callback);
  return () => wide.removeEventListener("change", callback);
};

const getMode = (path: string, isWide: boolean): Mode => {
  const isAny = (pages: string[]) => pages.some((page) => matchPath(page, path));
  if (isAny(["/work", "/work/:slug", "/blog"])) return isWide ? "whole" : "away";
  if (isAny(["/blog/:slug", "/talks", "/spinner"])) return "away";
  return "home";
};

/** Stays put between pages, so its pieces can move from one to the next */
export const Cube = () => {
  const { pathname } = useLocation();
  const isWide = useSyncExternalStore(onResize, () => wide.matches);
  const mode = getMode(pathname, isWide);
  // It's a lot to load for pages that don't have it
  const [isNeeded, setIsNeeded] = useState(false);
  if (mode !== "away" && !isNeeded) setIsNeeded(true);

  if (!isNeeded) return null;
  return (
    <ErrorBoundary fallback={null}>
      <Suspense fallback={null}>
        <RubiksCube mode={mode} />
      </Suspense>
    </ErrorBoundary>
  );
};
