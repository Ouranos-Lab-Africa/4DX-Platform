import { initTRPC, TRPCError } from "@trpc/server";
import superjson from "superjson";
import { type Context } from "./context";
import { loadActor } from "./access";
import { once } from "./deviceChanges";
import { plainError } from "./plainError";

export const SWITCHED_OFF = "Your account has been switched off. Ask your Admin if that's a mistake.";

const t = initTRPC.context<Context>().create({
  transformer: superjson,
  /** People read these, so they never get a code or a list of technical checks. */
  errorFormatter: ({ shape, error }) => ({ ...shape, message: plainError(error) }),
});

export const router = t.router;
export const publicProcedure = t.procedure;

export const protectedProcedure = t.procedure.use(async ({ ctx, next, type }) => {
  const userId = (ctx.session?.user as { id?: string } | undefined)?.id;
  if (!ctx.session || !userId) {
    throw new TRPCError({ code: "UNAUTHORIZED" });
  }
  // Checked every time, so switching someone off works straight away and not when their session ends.
  const look = () => ctx.db.user.findUnique({ where: { id: userId }, select: { deactivatedAt: true } }).then((u) => u);
  const user = await (type === "query" && ctx.asking ? (ctx.asking.user ??= look()) : look());
  if (!user || user.deactivatedAt) throw new TRPCError({ code: "UNAUTHORIZED", message: SWITCHED_OFF });

  const run = () => next({ ctx: { ...ctx, session: ctx.session!, userId } });
  const changeId = type === "mutation" ? ctx.req?.headers?.get?.("x-change-id") : null;
  return changeId ? once(ctx.db, changeId, userId, run) : run();
});

/** Signed-in user who belongs to an organization; ctx.actor carries their roles. */
export const actorProcedure = protectedProcedure.use(async ({ ctx, next, type }) => {
  // Shared between questions only: a change has to see roles as they are right then.
  const actor = await (type === "query" && ctx.asking ? (ctx.asking.actor ??= loadActor(ctx.db, ctx.userId)) : loadActor(ctx.db, ctx.userId));
  return next({ ctx: { ...ctx, actor } });
});
