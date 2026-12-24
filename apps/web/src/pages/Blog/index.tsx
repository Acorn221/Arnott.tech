import { useEffect } from "react";

import { Text } from "@/misc/Text";

import { PostGrid } from "./PostGrid";

export const Blog = () => {
  useEffect(() => {
    document.title = "Blog | James Arnott";
    return () => {
      document.title = "James Arnott";
    };
  }, []);

  return (
    <div className="max-w-[1280px] mx-auto p-4 flex flex-col gap-4 text-white">
      <h1 className="text-3xl p-2 text-center bg-zinc-800/75 rounded-xl">
        {Text.home.blog.title}
      </h1>
      <PostGrid />
    </div>
  );
};
