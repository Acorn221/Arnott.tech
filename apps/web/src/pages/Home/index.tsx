import { XyzTransition } from "@animxyz/react";
import { lazy, Suspense, useCallback, useEffect, useState } from "react";
import { AiFillLinkedin } from "react-icons/ai";
import { MdEmail } from "react-icons/md";
import { SiGmail } from "react-icons/si";
import { Link } from "react-router";

import { LINKEDIN_URL } from "@/misc/links";
import { StyledToolTip } from "@/misc/StyledComponents/StyledToolTip";
import { Text } from "@/misc/Text";
import { PostGrid } from "@/pages/Blog/PostGrid";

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

const fadeAnimation = "fade in-out delay-4 duration-24";

export const Home = () => {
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
      <Suspense fallback={null}>
        <StickySpinBalance />
      </Suspense>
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
              <Suspense fallback={<div className="flex-1 lg:h-96 lg:min-h-full w-full min-h-[40vh] bg-zinc-800/50 rounded-xl animate-pulse" />}>
                <FidgetSpinner className="flex-1 lg:h-96 lg:min-h-full w-full min-h-[40vh] select-none" />
              </Suspense>

              <Suspense fallback={null}>
                <div className="w-full flex lg:hidden">
                  <Shop />
                </div>
              </Suspense>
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

            <Suspense fallback={null}>
              <div className="w-full lg:grid hidden justify-center grid-cols-2">
                <Shop />
              </div>
            </Suspense>

            <div className="text-3xl p-2 bg-zinc-800/75 rounded-xl">
              {txt.blog.title}
              <div className="bg-white p-[2px] rounded-full mt-1" />
            </div>
            <PostGrid limit={6} />
            <Link
              to="/blog"
              className="text-xl p-3 bg-zinc-800/75 hover:bg-zinc-700/75 rounded-xl transition-colors"
            >
              {txt.blog.allPosts}
            </Link>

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
                  <StyledToolTip
                    placement="top"
                    arrow
                    title="James-Arnott-341705143"
                  >
                    <div className="m-auto w-[15vmin] flex-col flex">
                      <AiFillLinkedin className="w-[15vmin] h-full m-auto" />
                      <div>{txt.contactMe.linkedIn.text}</div>
                    </div>
                  </StyledToolTip>
                </div>

                <div
                  onClick={() => handleEmailLinkClick()}
                  className="flex-1 justify-center "
                >
                  <StyledToolTip
                    placement="top"
                    arrow
                    onOpen={() => requestEmail()}
                    title={email}
                  >
                    <div className="m-auto w-[15vmin] flex-col flex">
                      <MdEmail className="w-[15vmin] h-full cursor-pointer m-auto" />
                      <div>{txt.contactMe.email.text}</div>
                    </div>
                  </StyledToolTip>
                </div>

                <div
                  onClick={() => handleGmailLinkClick()}
                  className="flex-1 justify-center "
                >
                  <StyledToolTip
                    placement="top"
                    arrow
                    onOpen={() => requestEmail()}
                    title={email}
                  >
                    <div className="m-auto w-[15vmin] flex-col flex">
                      <SiGmail className="w-[15vmin] h-full cursor-pointer m-auto" />
                      <div>{txt.contactMe.gmail.text}</div>
                    </div>
                  </StyledToolTip>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
