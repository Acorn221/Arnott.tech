import { useTitle } from "@/hooks/useTitle";
import { TRPCProvider } from "@/lib/TRPCProvider";

import { PostList } from "./PostList";

export const Blog = () => {
  useTitle("Writing");

  return (
    <TRPCProvider>
      <PostList />
    </TRPCProvider>
  );
};
