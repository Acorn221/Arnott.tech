import { XyzTransition } from "@animxyz/react";
import { createLogger } from "@arnott/logger";
import { Fragment, lazy, Suspense, useEffect, useState } from "react";
import { AiFillChrome,AiFillGithub } from "react-icons/ai";
import { BiLinkExternal } from "react-icons/bi";
import { GiArchiveResearch } from "react-icons/gi";
import { ImFirefox } from "react-icons/im";

import { ErrorBoundary } from "@/components/ErrorBoundary";
import { TechStackSlotMachine } from "@/components/game/SlotMachine";
import { Text } from "@/misc/Text";

const RubiksCube = lazy(() =>
  import("@/components/RubiksCube").then((m) => ({ default: m.RubiksCube })),
);

const log = createLogger("ui:projects");

const txt = Text.home.projects;

const openLink = (link: string) => {
  window.open(link, "_blank");
};

export const Projects = () => {
  const [referrerSource, setReferrerSource] = useState<string | null>(null);

  useEffect(() => {
    if (document.referrer) {
      try {
        setReferrerSource(new URL(document.referrer).hostname.toLowerCase());
      } catch (e) {
        log.warn("Failed to parse referrer URL", { referrer: document.referrer, error: e });
      }
    }
  }, []);

  const filteredProjects = txt.arr.filter((project) => {
    if (!project.hideFromSource || !referrerSource) {
      return true;
    }
    return !project.hideFromSource.includes(referrerSource);
  });

  const renderPhoto = ({ photo, title }: (typeof filteredProjects)[0]) =>
    photo && (
      <XyzTransition appear xyz="fade in-out delay-8">
        <img src={photo} alt={title} className="w-64 mx-auto p-4" />
      </XyzTransition>
    );

  const renderProjectCard = (project: (typeof filteredProjects)[0]) => (
    <div className="flex flex-col bg-zinc-800/75 rounded-2xl">
      {project.title === "CubeAuthn" ? (
        <div className="h-80 md:h-96">
          <ErrorBoundary fallback={renderPhoto(project)}>
            <Suspense fallback={null}>
              <RubiksCube className="w-full h-full animate-fade-in" />
            </Suspense>
          </ErrorBoundary>
        </div>
      ) : (
        renderPhoto(project)
      )}
      <div className="text-3xl m-2">{project.title}</div>
      <div className="flex justify-center align-middle">
        <div className="bg-white p-[2px] rounded-full w-9/12 mt-1 m-auto" />
      </div>
      <div className="md:text-2xl text-xl m-3 flex-1">{project.text}</div>
      <div className="flex justify-center align-middle p-4 gap-4">
        {project.links?.map((link, linkIndex) => {
          let content;
          const iconStyles = "h-14 w-14 m-auto";
          switch (link.type) {
            case "github":
              content = <AiFillGithub className={iconStyles} />;
              break;
            case "chrome-web-store":
              content = <AiFillChrome className={iconStyles} />;
              break;
            case "firefox-web-store":
              content = <ImFirefox className={iconStyles} />;
              break;
            case "hosted":
              content = <BiLinkExternal className={iconStyles} />;
              break;
            case "paper":
              content = <GiArchiveResearch className={iconStyles} />;
              break;
            default:
              return link.type;
          }

          return (
            <div
              key={linkIndex}
              className="btn btn-circle btn-ghost flex justify-center align-middle h-20 w-20"
              onClick={() => openLink(link.url)}
            >
              {content}
            </div>
          );
        })}
      </div>
    </div>
  );

  const slotMachine = (
    <TechStackSlotMachine className="w-full h-full min-h-[400px]" />
  );

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
      {filteredProjects.map((project, i) => (
        <Fragment key={project.title}>
          {i === 1 && slotMachine}
          {renderProjectCard(project)}
        </Fragment>
      ))}
      {filteredProjects.length === 1 && slotMachine}
    </div>
  );
};
