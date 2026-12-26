import { lazy, Suspense, useEffect } from "react";
import { BrowserRouter as Router, Route,Routes } from "react-router";

import { StandardLayout } from "@/layout/StandardLayout";
import { RickRoll } from "@/misc/RickRoll";
import { Home } from "@/pages/Home";
import { NotFound } from "@/pages/NotFound";
import { Talks } from "@/pages/Talks";
import { Work } from "@/pages/Work";
import { ProjectPage } from "@/pages/Work/ProjectPage";
import { useAppDispatch } from "@/store/hooks";
import { addSpins } from "@/store/slices/gameSlice";

import { LighterfuelUninstall } from "./pages/Projects/LighterFuel/uninstall";

// Lazy load heavy pages
const StimulationSpinner = lazy(() =>
  import("@/pages/StimulationSpinner").then((m) => ({ default: m.StimulationSpinner })),
);

const Spinner = lazy(() =>
  import("@/pages/Spinner").then((m) => ({ default: m.Spinner })),
);

const Dev = lazy(() => import("@/pages/Dev").then((m) => ({ default: m.Dev })));

const Blog = lazy(() =>
  import("@/pages/Blog").then((m) => ({ default: m.Blog })),
);

const Article = lazy(() =>
  import("@/pages/Blog/Article").then((m) => ({ default: m.Article })),
);

const DevKeyboardShortcuts = () => {
  const dispatch = useAppDispatch();

  useEffect(() => {
    if (import.meta.env.PROD) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "=") {
        dispatch(addSpins(1_000_000_000));
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [dispatch]);

  return null;
};

export const App = () => (
  <Router>
    <DevKeyboardShortcuts />
    <Routes>
      <Route path="/r" element={<RickRoll />} />
      <Route
        path="/projects/lighterfuel/uninstall"
        element={<LighterfuelUninstall />}
      />
      <Route
        path="/dev"
        element={
          <Suspense fallback={null}>
            <Dev />
          </Suspense>
        }
      />
      <Route
        path="/stimulation-spinner"
        element={
          <Suspense fallback={<div className="min-h-screen bg-black" />}>
            <StimulationSpinner />
          </Suspense>
        }
      />
      <Route element={<StandardLayout />}>
        <Route path="/" element={<Home />} />
        <Route path="J4a-website/" element={<Home />} />
        <Route
          path="/blog"
          element={
            <Suspense fallback={<div className="min-h-screen" />}>
              <Blog />
            </Suspense>
          }
        />
        <Route path="/work" element={<Work />} />
        <Route path="/work/:slug" element={<ProjectPage />} />
        <Route path="/talks" element={<Talks />} />
        <Route
          path="/spinner"
          element={
            <Suspense fallback={null}>
              <Spinner />
            </Suspense>
          }
        />
        <Route
          path="/blog/:slug"
          element={
            <Suspense fallback={<div className="min-h-screen" />}>
              <Article />
            </Suspense>
          }
        />
        <Route path="/*" element={<NotFound />} />
      </Route>
    </Routes>
  </Router>
);
