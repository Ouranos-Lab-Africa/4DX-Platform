import { getServerSession, type Session } from "next-auth";
import { authOptions } from "./authOptions";
import type { Actor } from "./access";
import { db } from "./db";
import { markUsed } from "./keepAwake";
import { type NextRequest } from "next/server";

type Asking = { user?: Promise<{ deactivatedAt: Date | null } | null>; actor?: Promise<Actor> };

export type Context = {
  db: typeof db;
  session: Session | null;
  req: NextRequest;
  /** Who is asking. A page asks for several things in one go, so it's looked up once for all of them (server/trpc.ts). */
  asking?: Asking;
};

export async function createContext(req: NextRequest): Promise<Context> {
  const session = await getServerSession(authOptions);
  if (session) markUsed();
  return { db, session, req, asking: {} };
}
