import { createTRPCReact } from "@trpc/react-query";
import { httpBatchLink } from "@trpc/client";
import { QueryClient } from "@tanstack/react-query";
import superjson from "superjson";
import type { AppRouter } from "../../server/routers/_app";

export const trpc = createTRPCReact<AppRouter>();

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 15 * 1000,
      // Asking again won't bring back something that was deleted or isn't yours to see.
      retry: (count, error) => {
        const status = (error as { data?: { httpStatus?: number } }).data?.httpStatus ?? 0;
        return !(status >= 400 && status < 500) && count < 3;
      },
      refetchInterval: 30 * 1000,
      refetchOnWindowFocus: true,
      gcTime: 10 * 60 * 1000, // 10 minutes
    },
  },
});

export const trpcClient = trpc.createClient({
  links: [
    httpBatchLink({
      url: "/api/trpc",
      transformer: superjson,
      fetch: async (input, init) => {
        return fetch(input, { ...init, credentials: "include" });
      },
    }),
  ],
});
