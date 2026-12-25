import { useEffect, useState } from "react";
import { FaPlay } from "react-icons/fa";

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
        <span className="flex h-20 w-20 items-center justify-center rounded-full bg-white text-black shadow-lg transition-transform group-hover:scale-110 motion-reduce:transform-none">
          <FaPlay className="ml-1 h-8 w-8" />
        </span>
      </span>
    </button>
  );
};

export const Talks = () => {
  useEffect(() => {
    document.title = "Talks | James Arnott";
    return () => {
      document.title = "James Arnott";
    };
  }, []);

  return (
    <div className="mx-auto flex max-w-[1280px] flex-col gap-6 p-4 text-white">
      <h1 className="pt-6 text-3xl font-bold md:text-5xl">Talks</h1>
      {talks.map((talk) => (
        <article
          key={talk.videoId}
          className="overflow-hidden rounded-2xl bg-zinc-900 text-left ring-1 ring-white/10"
        >
          <Video {...talk} />
          <div className="flex flex-col gap-3 p-5 md:p-10">
            <p className="text-zinc-400">
              {talk.event} · {talk.date}
            </p>
            <h2 className="text-2xl font-bold leading-snug md:text-4xl">
              {talk.title}
            </h2>
            <p className="max-w-4xl text-zinc-300 md:text-lg">
              {talk.description}
            </p>
            <a
              href={talk.writeUp}
              target="_blank"
              rel="noopener"
              className="self-start underline underline-offset-4 hover:text-zinc-300"
            >
              Read the write-up
            </a>
          </div>
        </article>
      ))}
    </div>
  );
};
