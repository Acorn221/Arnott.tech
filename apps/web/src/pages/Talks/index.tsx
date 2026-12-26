import { useState } from "react";
import { FaPlay } from "react-icons/fa";

import { useTitle } from "@/hooks/useTitle";

import defCon34 from "./def-con-34.webp";

const talks = [
  {
    videoId: "fti-TfOzu5g",
    title: "8 Out of 10 Banks in Belgium HATE This One Weird eID RCE",
    event: "DEF CON 34, Main Stage",
    date: "August 2026",
    description:
      "How any website could read your Belgian eID and bank card, recover your PIN, and run code on your PC, through a signing extension used by 8 of the 10 largest banks in Belgium and over 60 government agencies.",
    cover: defCon34,
    writeUp: "https://amibeingpwned.com/blog/8-in-10-banks-in-belgium",
  },
];

const Video = ({ videoId, title, cover }: (typeof talks)[0]) => {
  const [isPlaying, setIsPlaying] = useState(false);

  if (isPlaying) {
    return (
      <iframe
        src={`https://www.youtube-nocookie.com/embed/${videoId}?autoplay=1`}
        title={title}
        allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
        referrerPolicy="strict-origin-when-cross-origin"
        allowFullScreen
        className="aspect-video w-full"
      />
    );
  }

  return (
    <button
      type="button"
      onClick={() => setIsPlaying(true)}
      aria-label={`Play ${title}`}
      className="group relative block aspect-video w-full overflow-hidden"
    >
      <img src={cover} alt="" className="h-full w-full object-cover" />
      <span className="absolute inset-0 flex items-center justify-center bg-black/20 transition-colors group-hover:bg-black/0">
        <span className="flex h-20 w-20 items-center justify-center rounded-full bg-white text-black transition-transform group-hover:scale-110 motion-reduce:transform-none">
          <FaPlay className="ml-1 h-8 w-8" />
        </span>
      </span>
    </button>
  );
};

export const Talks = () => {
  useTitle("Talks");

  return (
    <div className="flex max-w-[760px] flex-col gap-16">
      {talks.map((talk) => (
        <article key={talk.videoId} className="flex flex-col gap-[1.1em]">
          <Video {...talk} />
          <div>
            <h1>{talk.title}</h1>
            <p className="text-quiet">
              {talk.event}, {talk.date}
            </p>
          </div>
          <p>{talk.description}</p>
          <a href={talk.writeUp} target="_blank" rel="noopener" className="link tap self-start">
            Read the write-up
          </a>
        </article>
      ))}
    </div>
  );
};
