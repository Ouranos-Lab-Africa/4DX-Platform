"use client";

import { useEffect } from "react";
import { SessionProvider } from "next-auth/react";
import { QueryClientProvider } from "@tanstack/react-query";
import { trpc, queryClient, trpcClient } from "@/lib/trpc";
import { useThemeKeeper } from "@/lib/theme";
import { watchInstall } from "@/lib/offline/ui";

export default function Providers({ children }: { children: React.ReactNode }) {
  useEffect(watchInstall, []);
  useThemeKeeper();
  return (
    <QueryClientProvider client={queryClient}>
      <trpc.Provider client={trpcClient} queryClient={queryClient}>
        <SessionProvider>{children}</SessionProvider>
      </trpc.Provider>
    </QueryClientProvider>
  );
}
