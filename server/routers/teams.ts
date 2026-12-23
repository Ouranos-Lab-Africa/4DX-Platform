import { z } from "zod";
import { TRPCError } from "@trpc/server";
import type { PrismaClient, TeamRole } from "@/generated/prisma/client";
import { router, actorProcedure } from "../trpc";
import { canViewTeam, isAdmin, managesTeam } from "../access";
import { notify } from "../notify";
import { auditLog } from "../audit";

/**
 * Put a person on a team with a role. A team has one LEAD and one DEPUTY:
 * giving the role to someone else makes the previous holder a MEMBER.
 * The MD and MD Assistant sit above teams and can't join one.
 */
export async function placeOnTeam(db: PrismaClient, orgId: string, teamId: string, userId: string, role: TeamRole) {
  const membership = await db.orgMembership.findUnique({ where: { userId_orgId: { userId, orgId } }, include: { user: { select: { deactivatedAt: true } } } });
  if (!membership || membership.user.deactivatedAt) throw new TRPCError({ code: "NOT_FOUND", message: "That person isn't in this organization." });
  if (membership.role === "MD" || membership.role === "MD_ASSISTANT") {
    throw new TRPCError({ code: "BAD_REQUEST", message: "The MD and MD Assistant lead from above and can't be on a team." });
  }
  if (role !== "MEMBER") {
    await db.teamMembership.updateMany({
      where: { teamId, role, userId: { not: userId } },
      data: { role: "MEMBER" },
    });
  }
  return db.teamMembership.upsert({
    where: { userId_teamId: { userId, teamId } },
    create: { userId, teamId, role },
    update: { role },
  });
}

async function loadTeam(db: PrismaClient, orgId: string, teamId: string) {
  const team = await db.team.findFirst({ where: { id: teamId, orgId } });
  if (!team) throw new TRPCError({ code: "NOT_FOUND", message: "Team not found." });
  return team;
}

export const teamsRouter = router({
  get: actorProcedure.input(z.object({ teamId: z.string() })).query(async ({ ctx, input }) => {
    const { actor, db } = ctx;
    if (!canViewTeam(actor, input.teamId)) throw new TRPCError({ code: "FORBIDDEN" });
    const team = await db.team.findFirst({
      where: { id: input.teamId, orgId: actor.orgId },
      include: {
        members: {
          include: { user: { select: { id: true, name: true, email: true } } },
          orderBy: { joinedAt: "asc" },
        },
      },
    });
    if (!team) throw new TRPCError({ code: "NOT_FOUND" });
    const order = { LEAD: 0, DEPUTY: 1, MEMBER: 2 } as const;
    return {
      ...team,
      members: [...team.members].sort((a, b) => order[a.role] - order[b.role] || a.user.name.localeCompare(b.user.name)),
      canManage: managesTeam(actor, team.id) || isAdmin(actor),
      canAssignRoles: isAdmin(actor),
    };
  }),

  /** Admin: any role. Lead/Deputy: add plain members to their own team. */
  addMember: actorProcedure
    .input(z.object({ teamId: z.string(), userId: z.string(), role: z.enum(["LEAD", "DEPUTY", "MEMBER"]).default("MEMBER") }))
    .mutation(async ({ ctx, input }) => {
      const { actor, db } = ctx;
      const team = await loadTeam(db, actor.orgId, input.teamId);
      if (!isAdmin(actor) && !(managesTeam(actor, team.id) && input.role === "MEMBER")) {
        throw new TRPCError({ code: "FORBIDDEN", message: "Only an Admin can choose Leads and Deputies." });
      }
      const seat = await placeOnTeam(db, actor.orgId, team.id, input.userId, input.role);
      await notify(db, {
        userIds: [input.userId],
        type: "TEAM_MEMBER_ADDED",
        excludeUserId: actor.userId,
        payload: {
          title: input.role === "MEMBER" ? `You were added to ${team.name}` : `You are now ${input.role === "LEAD" ? "Team Lead" : "Deputy"} of ${team.name}`,
          link: `/dashboard/team?team=${team.id}`,
        },
      });
      await auditLog({ db, actorUserId: actor.userId, entityType: "TEAM", entityId: team.id, action: "TEAM_MEMBER_ADDED", after: { userId: input.userId, role: input.role } });
      return seat;
    }),

  setRole: actorProcedure
    .input(z.object({ teamId: z.string(), userId: z.string(), role: z.enum(["LEAD", "DEPUTY", "MEMBER"]) }))
    .mutation(async ({ ctx, input }) => {
      const { actor, db } = ctx;
      if (!isAdmin(actor)) throw new TRPCError({ code: "FORBIDDEN", message: "Only an Admin can change team roles." });
      const team = await loadTeam(db, actor.orgId, input.teamId);
      return placeOnTeam(db, actor.orgId, team.id, input.userId, input.role);
    }),

  removeMember: actorProcedure
    .input(z.object({ teamId: z.string(), userId: z.string() }))
    .mutation(async ({ ctx, input }) => {
      const { actor, db } = ctx;
      const team = await loadTeam(db, actor.orgId, input.teamId);
      const seat = await db.teamMembership.findUnique({ where: { userId_teamId: { userId: input.userId, teamId: team.id } } });
      if (!seat) throw new TRPCError({ code: "NOT_FOUND" });
      if (!isAdmin(actor) && !(managesTeam(actor, team.id) && seat.role === "MEMBER")) {
        throw new TRPCError({ code: "FORBIDDEN", message: "Only an Admin can remove a Lead or Deputy." });
      }
      await db.teamMembership.delete({ where: { id: seat.id } });
      await auditLog({ db, actorUserId: actor.userId, entityType: "TEAM", entityId: team.id, action: "TEAM_MEMBER_REMOVED", before: { userId: input.userId, role: seat.role } });
      return { ok: true };
    }),

  update: actorProcedure
    .input(z.object({ teamId: z.string(), name: z.string().trim().min(2).max(80).optional(), description: z.string().trim().max(500).nullable().optional() }))
    .mutation(async ({ ctx, input }) => {
      const { actor, db } = ctx;
      const team = await loadTeam(db, actor.orgId, input.teamId);
      if (!isAdmin(actor) && !managesTeam(actor, team.id)) throw new TRPCError({ code: "FORBIDDEN" });
      return db.team.update({
        where: { id: team.id },
        data: { name: input.name, description: input.description === undefined ? undefined : input.description || null },
      });
    }),
});
