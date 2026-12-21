import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { router, actorProcedure } from "../trpc";
import { canViewTeam, isOrgLeader } from "../access";
import { orgScoreboard, teamScoreboard } from "../scoreboard";

export const scoreboardRouter = router({
  team: actorProcedure
    .input(z.object({ teamId: z.string(), weeksAgo: z.number().int().min(0).max(52).default(0) }))
    .query(async ({ ctx, input }) => {
      if (!canViewTeam(ctx.actor, input.teamId)) throw new TRPCError({ code: "FORBIDDEN" });
      const team = await ctx.db.team.findFirst({ where: { id: input.teamId, orgId: ctx.actor.orgId } });
      if (!team) throw new TRPCError({ code: "NOT_FOUND", message: "Team not found." });
      return teamScoreboard(ctx.db, input.teamId, ctx.actor.timeZone, input.weeksAgo);
    }),

  org: actorProcedure
    .input(z.object({ weeksAgo: z.number().int().min(0).max(52).default(0) }))
    .query(async ({ ctx, input }) => {
      if (!isOrgLeader(ctx.actor) && ctx.actor.leadTeamIds.length === 0 && ctx.actor.orgRole !== "ADMIN") {
        throw new TRPCError({ code: "FORBIDDEN", message: "The company scoreboard is for the MD, Assistant and Team Leads." });
      }
      return orgScoreboard(ctx.db, ctx.actor.orgId, ctx.actor.timeZone, input.weeksAgo);
    }),
});
