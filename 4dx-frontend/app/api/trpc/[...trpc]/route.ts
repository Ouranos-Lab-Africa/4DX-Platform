import { fetchRequestHandler } from "@trpc/server/adapters/fetch";
import { type NextRequest } from "next/server";
import { appRouter } from "../../../../../server/routers/_app";
import { isWarmUp, warmUp } from "../../../../../server/warmUp";
import { createContext } from "../../../../../server/context";

const handler = async (req: NextRequest) => {
  if (isWarmUp(req)) {
    await warmUp();
    return new Response("ok");
  }
  return fetchRequestHandler({
    endpoint: "/api/trpc",
    req,
    router: appRouter,
    createContext: () => createContext(req),
  });
};

export { handler as GET, handler as POST };
