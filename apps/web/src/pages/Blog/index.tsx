import { useTitle } from "@/hooks/useTitle";
import { TRPCProvider } from "@/lib/TRPCProvider";

import { PostList } from "./PostList";

export const Blog = () => {
  useTitle("Writing");

  return (
    <TRPCProvider>
      <h1 className="sr-only">Writing</h1>
      <PostList />
    </TRPCProvider>
  );
};
