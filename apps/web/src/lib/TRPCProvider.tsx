import { QueryClientProvider } from "@tanstack/react-query";

import { createQueryClient,createTRPCClient, trpc } from "./trpc";

const queryClient = createQueryClient();
const trpcClient = createTRPCClient();

interface TRPCProviderProps {
  children: React.ReactNode;
}

export function TRPCProvider({ children }: TRPCProviderProps) {
  return (
    <trpc.Provider client={trpcClient} queryClient={queryClient}>
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    </trpc.Provider>
  );
}
