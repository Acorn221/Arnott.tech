import { XyzTransition } from "@animxyz/react";
import { lazy, Suspense, useCallback, useEffect, useRef, useState } from "react";
import { AiFillLinkedin } from "react-icons/ai";
import { MdEmail } from "react-icons/md";
import { SiGmail } from "react-icons/si";

import { ErrorBoundary } from "@/components/ErrorBoundary";
import { LINKEDIN_URL } from "@/misc/links";
import { Text } from "@/misc/Text";
import { Tooltip } from "@/misc/Tooltip";

import { Carousel } from "./Carousel";
import { IconSlide } from "./Carousel/Slides/IconSlide";
import { slides } from "./Carousel/Slides/slides";
import { Projects } from "./Projects";
import { getEmail } from "./util/misc";

// Lazy load game components (Three.js is heavy)
const FidgetSpinner = lazy(() =>
  import("@/components/game/FidgetSpinner").then((m) => ({ default: m.FidgetSpinner })),
);
const Shop = lazy(() =>
  import("@/components/game/Shop").then((m) => ({ default: m.Shop })),
);
const StickySpinBalance = lazy(() =>
  import("@/components/game/StickySpinBalance").then((m) => ({
    default: m.StickySpinBalance,
  })),
);

const txt = Text.home;

const fadeAnimation = "fade in-out duration-8";

export const Home = () => {
  const spinnerRef = useRef<HTMLDivElement>(null);
  const [email, setEmail] = useState("/");

  const requestEmail = useCallback(() => {
    const unencryptedEmail = getEmail();
    setEmail(unencryptedEmail);
    return unencryptedEmail;
  }, []);

  useEffect(() => {
    requestEmail();
  });

  const getGmailLink = useCallback(
    () =>
      `https://mail.google.com/mail/u/0/?fs=1&to=${encodeURIComponent(
        requestEmail(),
      )}&su=I'm%20here%20from%20a.rno.tt!&tf=cm`,
    [requestEmail],
  );

  const handleGmailLinkClick = useCallback(() => {
    window.open(getGmailLink());
  }, [getGmailLink]);

  const handleLinkedInLinkClick = useCallback(() => {
    window.open(LINKEDIN_URL);
  }, []);

  const handleEmailLinkClick = useCallback(() => {
    window.open(`mailto:${requestEmail()}`);
  }, [requestEmail]);

  return (
    <div className="h-full text-white">
      <ErrorBoundary fallback={null}>
        <Suspense fallback={null}>
          <StickySpinBalance spinnerRef={spinnerRef} />
        </Suspense>
      </ErrorBoundary>
      <XyzTransition appear xyz={`${fadeAnimation} down-2`}>
        <div className="text-5xl text-center py-5 h-[10vh] min-h-[2em] min-w-fit">
          {txt.title}
        </div>
      </XyzTransition>
      <XyzTransition appear xyz={`${fadeAnimation} up-2`}>
        <div>
          <Carousel className="h-[35vh] min-h-[5em]">
            {slides.map((slide, index) => (
              <IconSlide key={slide.className} index={index} {...slide} />
            ))}
          </Carousel>
        </div>
      </XyzTransition>

      <div className="flex justify-center">
        <div className="min-h-[5em] flex flex-col align-middle justify-center gap-4 max-w-[1280px]">
          <div className="flex-col flex gap-4 text-center">
            <div className="flex flex-col lg:flex-row gap-4">
              <div ref={spinnerRef} className="flex-1 w-full">
                <ErrorBoundary fallback={<div className="h-[40vh] lg:h-96" />}>
                  <Suspense
                    fallback={
                      <div className="h-[40vh] lg:h-96 bg-zinc-800/50 rounded-xl animate-pulse" />
                    }
                  >
                    <FidgetSpinner className="flex flex-col w-full h-[40vh] lg:h-96 select-none" />
                  </Suspense>
                </ErrorBoundary>
                <div className="h-16 px-4 flex items-center">
                  <ErrorBoundary fallback={null}>
                    <Suspense fallback={null}>
                      <Shop compact />
                    </Suspense>
                  </ErrorBoundary>
                </div>
              </div>
              <XyzTransition appear xyz={`${fadeAnimation} down-2 short-100%`}>
                <div className="flex-1 px-5">
                  <div className="text-3xl p-2 bg-zinc-800/75 rounded-xl ">
                    {txt.intro.title}
                    <div className="bg-white p-[2px] rounded-full mt-1" />
                  </div>
                  <div className="md:text-2xl text-xl p-5 bg-zinc-800/75 rounded-xl">
                    {txt.intro.text}
                  </div>
                </div>
              </XyzTransition>
            </div>

            <div className="text-3xl p-2 bg-zinc-800/75 rounded-xl">
              {txt.projects.title}
              <div className="bg-white p-[2px] rounded-full mt-1" />
            </div>
            <Projects />
            <div className="rounded-xl bg-zinc-800/75 p-5 flex-col flex">
              <div className="underline text-center text-3xl">
                {txt.contactMe.title}
              </div>
              <div className="flex w-full text-center justify-center m-2">
                <div
                  className="flex-1 justify-center"
                  onClick={() => handleLinkedInLinkClick()}
                >
                  <Tooltip
                    placement="top"
                    title="James-Arnott-341705143"
                  >
                    <div className="m-auto w-[15vmin] flex-col flex">
                      <AiFillLinkedin className="w-[15vmin] h-full m-auto" />
                      <div>{txt.contactMe.linkedIn.text}</div>
                    </div>
                  </Tooltip>
                </div>

                <div
                  onClick={() => handleEmailLinkClick()}
                  className="flex-1 justify-center "
                >
                  <Tooltip
                    placement="top"
                    onOpen={() => requestEmail()}
                    title={email}
                  >
                    <div className="m-auto w-[15vmin] flex-col flex">
                      <MdEmail className="w-[15vmin] h-full cursor-pointer m-auto" />
                      <div>{txt.contactMe.email.text}</div>
                    </div>
                  </Tooltip>
                </div>

                <div
                  onClick={() => handleGmailLinkClick()}
                  className="flex-1 justify-center "
                >
                  <Tooltip
                    placement="top"
                    onOpen={() => requestEmail()}
                    title={email}
                  >
                    <div className="m-auto w-[15vmin] flex-col flex">
                      <SiGmail className="w-[15vmin] h-full cursor-pointer m-auto" />
                      <div>{txt.contactMe.gmail.text}</div>
                    </div>
                  </Tooltip>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
