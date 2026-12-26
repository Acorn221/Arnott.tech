import { lazy, Suspense, useState } from "react";
import { matchPath, useLocation } from "react-router";

import { ErrorBoundary } from "@/components/ErrorBoundary";
import type { Mode } from "@/components/RubiksCube/piece-pose";
import { getPiece, projects } from "@/content/work/projects";

const RubiksCube = lazy(() =>
  import("@/components/RubiksCube").then((m) => ({ default: m.RubiksCube })),
);

/** Not any project's, for pages that don't exist */
const LOST_PIECE = 11;

const getMode = (path: string): { mode: Mode; single?: number } => {
  if (path === "/" || matchPath("/J4a-website", path)) return { mode: "home" };
  if (matchPath("/work", path) || matchPath("/blog", path)) return { mode: "list" };
  const slug = matchPath("/work/:slug", path)?.params.slug;
  const project = projects.find((p) => p.slug === slug);
  if (project) return { mode: "single", single: getPiece(project) };
  const hasNoCube = ["/blog/:slug", "/talks", "/spinner"].some((page) => matchPath(page, path));
  return hasNoCube ? { mode: "away" } : { mode: "single", single: LOST_PIECE };
};

/** Stays put between pages, so its pieces can move from one to the next */
export const Cube = () => {
  const { pathname } = useLocation();
  const { mode, single } = getMode(pathname);
  // It's a lot to load for pages that don't have it
  const [isNeeded, setIsNeeded] = useState(false);
  if (mode !== "away" && !isNeeded) setIsNeeded(true);

  if (!isNeeded) return null;
  return (
    <ErrorBoundary fallback={null}>
      <Suspense fallback={null}>
        <RubiksCube mode={mode} single={single} />
      </Suspense>
    </ErrorBoundary>
  );
};
