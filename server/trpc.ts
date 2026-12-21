import { initTRPC, TRPCError } from "@trpc/server";
import superjson from "superjson";
import { type Context } from "./context";
import { loadActor } from "./access";

const t = initTRPC.context<Context>().create({
  transformer: superjson,
});

export const router = t.router;
export const publicProcedure = t.procedure;

export const protectedProcedure = t.procedure.use(({ ctx, next }) => {
  const userId = (ctx.session?.user as { id?: string } | undefined)?.id;
  if (!ctx.session || !userId) {
    throw new TRPCError({ code: "UNAUTHORIZED" });
  }
  return next({
    ctx: {
      ...ctx,
      session: ctx.session,
      userId,
    },
  });
});

/** Signed-in user who belongs to an organization; ctx.actor carries their roles. */
export const actorProcedure = protectedProcedure.use(async ({ ctx, next }) => {
  const actor = await loadActor(ctx.db, ctx.userId);
  return next({ ctx: { ...ctx, actor } });
});
