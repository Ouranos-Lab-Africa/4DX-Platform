import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { router, actorProcedure } from "../trpc";
import { canViewTeam, isOrgLeader, visibleTaskWhere } from "../access";
import { orgScoreboard, teamScoreboard } from "../scoreboard";
import { weekRange } from "../time";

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
        throw new TRPCError({ code: "FORBIDDEN", message: "The company's progress is for the MD, Assistant and Team Leads." });
      }
      return orgScoreboard(ctx.db, ctx.actor.orgId, ctx.actor.timeZone, input.weeksAgo);
    }),

  /**
   * What a lead measure's number is made of: the finished tasks behind it.
   * Members only see their own tasks, so other people's are summed per person
   * (which the team scoreboard already shows) without their titles.
   */
  measure: actorProcedure
    .input(z.object({ leadMeasureId: z.string(), weeksAgo: z.number().int().min(0).max(52).default(0), userId: z.string().optional() }))
    .query(async ({ ctx, input }) => {
      const { actor, db } = ctx;
      const lm = await db.leadMeasure.findFirst({
        where: { id: input.leadMeasureId, wig: { orgId: actor.orgId } },
        include: {
          wig: { select: { title: true, teamId: true, team: { select: { name: true } } } },
          feeders: { where: { archivedAt: null, wig: { status: "ACTIVE" } }, select: { id: true } },
        },
      });
      if (!lm) throw new TRPCError({ code: "NOT_FOUND", message: "Weekly target not found." });
      const allowed = lm.wig.teamId
        ? canViewTeam(actor, lm.wig.teamId)
        : isOrgLeader(actor) || actor.leadTeamIds.length > 0 || actor.orgRole === "ADMIN";
      if (!allowed) throw new TRPCError({ code: "FORBIDDEN" });

      const range = weekRange(actor.timeZone, new Date(), input.weeksAgo);
      const where = {
        leadMeasureId: { in: [lm.id, ...lm.feeders.map((f) => f.id)] },
        status: "DONE" as const,
        completedAt: { gte: range.start, lt: range.end },
        ...(input.userId ? { assigneeId: input.userId } : {}),
      };
      const [all, visible] = await Promise.all([
        db.task.findMany({
          where,
          orderBy: { completedAt: "desc" },
          select: {
            id: true,
            title: true,
            countValue: true,
            completedAt: true,
            assignee: { select: { id: true, name: true } },
            leadMeasure: { select: { wig: { select: { team: { select: { name: true } } } } } },
          },
        }),
        db.task.findMany({ where: { AND: [where, visibleTaskWhere(actor)] }, select: { id: true } }),
      ]);
      const canOpen = new Set(visible.map((t) => t.id));
      return {
        id: lm.id,
        name: lm.name,
        description: lm.description,
        unit: lm.unit,
        wigTitle: lm.wig.title,
        teamName: lm.wig.team?.name ?? null,
        weekLabel: range.label,
        total: all.reduce((sum, t) => sum + t.countValue, 0),
        tasks: all.map((t) => ({
          id: canOpen.has(t.id) ? t.id : null,
          title: canOpen.has(t.id) ? t.title : null,
          countValue: t.countValue,
          completedAt: t.completedAt,
          assignee: t.assignee,
          team: t.leadMeasure?.wig.team?.name ?? null,
        })),
      };
    }),
});
