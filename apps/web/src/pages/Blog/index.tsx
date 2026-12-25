import { useEffect } from "react";

import { TRPCProvider } from "@/lib/TRPCProvider";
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
    <div className="max-w-[1280px] mx-auto p-4 flex flex-col gap-6 text-white">
      <h1 className="pt-6 text-3xl font-bold md:text-5xl">
        {Text.home.blog.title}
      </h1>
      <TRPCProvider>
        <PostGrid />
      </TRPCProvider>
    </div>
  );
};
