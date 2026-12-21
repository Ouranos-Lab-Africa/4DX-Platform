import { z } from "zod";
import { TRPCError } from "@trpc/server";
import bcrypt from "bcryptjs";
import { router, actorProcedure } from "../trpc";
import { requireAdmin } from "../access";
import { auditLog } from "../audit";
import { safeTimeZone } from "../time";
import { placeOnTeam } from "./teams";

const orgRole = z.enum(["ADMIN", "MD", "MD_ASSISTANT", "MEMBER"]);
const teamRole = z.enum(["LEAD", "DEPUTY", "MEMBER"]);

function slugify(name: string) {
  return (
    name
      .toLowerCase()
      .normalize("NFKD")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 40) || "team"
  );
}

export const adminRouter = router({
  overview: actorProcedure.query(async ({ ctx }) => {
    const { actor, db } = ctx;
    requireAdmin(actor);
    const [org, users, teams] = await Promise.all([
      db.organization.findUniqueOrThrow({
        where: { id: actor.orgId },
        select: { id: true, name: true, slug: true, timezone: true },
      }),
      db.orgMembership.findMany({
        where: { orgId: actor.orgId },
        orderBy: { user: { name: "asc" } },
        select: {
          role: true,
          user: {
            select: {
              id: true,
              name: true,
              email: true,
              createdAt: true,
              teamMemberships: {
                where: { team: { archivedAt: null } },
                select: { role: true, team: { select: { id: true, name: true } } },
              },
            },
          },
        },
      }),
      db.team.findMany({
        where: { orgId: actor.orgId, archivedAt: null },
        orderBy: { name: "asc" },
        include: {
          members: {
            include: { user: { select: { id: true, name: true } } },
            orderBy: { joinedAt: "asc" },
          },
        },
      }),
    ]);
    return {
      org,
      users: users.map((u) => ({ ...u.user, orgRole: u.role, teams: u.user.teamMemberships })),
      teams: teams.map((t) => ({
        id: t.id,
        name: t.name,
        slug: t.slug,
        description: t.description,
        lead: t.members.find((m) => m.role === "LEAD")?.user ?? null,
        deputy: t.members.find((m) => m.role === "DEPUTY")?.user ?? null,
        members: t.members.map((m) => ({ ...m.user, role: m.role })),
      })),
    };
  }),

  updateOrg: actorProcedure
    .input(z.object({ name: z.string().trim().min(2).max(120).optional(), timezone: z.string().optional() }))
    .mutation(async ({ ctx, input }) => {
      requireAdmin(ctx.actor);
      if (input.timezone && safeTimeZone(input.timezone) !== input.timezone) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "Unknown timezone." });
      }
      return ctx.db.organization.update({
        where: { id: ctx.actor.orgId },
        data: { name: input.name, timezone: input.timezone },
      });
    }),

  createUser: actorProcedure
    .input(
      z.object({
        name: z.string().trim().min(1).max(120),
        email: z.string().trim().toLowerCase().email(),
        password: z.string().min(8, "Use at least 8 characters."),
        orgRole: orgRole.default("MEMBER"),
        teamId: z.string().optional(),
        teamRole: teamRole.default("MEMBER"),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const { actor, db } = ctx;
      requireAdmin(actor);
      if (await db.user.findUnique({ where: { email: input.email } })) {
        throw new TRPCError({ code: "CONFLICT", message: "Someone already has an account with this email." });
      }
      await assertRoleFree(db, actor.orgId, input.orgRole);
      if (input.teamId && (input.orgRole === "MD" || input.orgRole === "MD_ASSISTANT")) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "The MD and MD Assistant can't be on a team." });
      }

      const user = await db.user.create({
        data: {
          name: input.name,
          email: input.email,
          passwordHash: await bcrypt.hash(input.password, 12),
          orgMemberships: { create: { orgId: actor.orgId, role: input.orgRole } },
        },
      });
      if (input.teamId) {
        const team = await db.team.findFirst({ where: { id: input.teamId, orgId: actor.orgId } });
        if (!team) throw new TRPCError({ code: "NOT_FOUND", message: "Team not found." });
        await placeOnTeam(db, actor.orgId, team.id, user.id, input.teamRole);
      }
      await auditLog({ db, actorUserId: actor.userId, entityType: "USER", entityId: user.id, action: "USER_CREATED", after: { email: user.email, orgRole: input.orgRole } });
      return { id: user.id };
    }),

  setOrgRole: actorProcedure
    .input(z.object({ userId: z.string(), role: orgRole }))
    .mutation(async ({ ctx, input }) => {
      const { actor, db } = ctx;
      requireAdmin(actor);
      const membership = await db.orgMembership.findUnique({
        where: { userId_orgId: { userId: input.userId, orgId: actor.orgId } },
      });
      if (!membership) throw new TRPCError({ code: "NOT_FOUND" });
      if (membership.role === input.role) return membership;
      if (input.userId === actor.userId && input.role !== "ADMIN") {
        const admins = await db.orgMembership.count({ where: { orgId: actor.orgId, role: "ADMIN" } });
        if (admins <= 1) throw new TRPCError({ code: "BAD_REQUEST", message: "Make someone else an Admin first." });
      }
      await assertRoleFree(db, actor.orgId, input.role, input.userId);
      if (input.role === "MD" || input.role === "MD_ASSISTANT") {
        const seats = await db.teamMembership.count({ where: { userId: input.userId, team: { archivedAt: null } } });
        if (seats > 0) {
          throw new TRPCError({
            code: "BAD_REQUEST",
            message: "Remove this person from their teams first — the MD and Assistant sit above teams.",
          });
        }
      }
      const updated = await db.orgMembership.update({ where: { id: membership.id }, data: { role: input.role } });
      await auditLog({ db, actorUserId: actor.userId, entityType: "USER", entityId: input.userId, action: "ORG_MEMBER_ROLE_UPDATED", before: { role: membership.role }, after: { role: input.role } });
      return updated;
    }),

  resetPassword: actorProcedure
    .input(z.object({ userId: z.string(), password: z.string().min(8, "Use at least 8 characters.") }))
    .mutation(async ({ ctx, input }) => {
      requireAdmin(ctx.actor);
      const membership = await ctx.db.orgMembership.findUnique({
        where: { userId_orgId: { userId: input.userId, orgId: ctx.actor.orgId } },
      });
      if (!membership) throw new TRPCError({ code: "NOT_FOUND" });
      await ctx.db.user.update({
        where: { id: input.userId },
        data: { passwordHash: await bcrypt.hash(input.password, 12) },
      });
      return { ok: true };
    }),

  /** Remove someone who has no work history; otherwise take them off their teams instead. */
  deleteUser: actorProcedure.input(z.object({ userId: z.string() })).mutation(async ({ ctx, input }) => {
    const { actor, db } = ctx;
    requireAdmin(actor);
    if (input.userId === actor.userId) throw new TRPCError({ code: "BAD_REQUEST", message: "You can't delete yourself." });
    const membership = await db.orgMembership.findUnique({
      where: { userId_orgId: { userId: input.userId, orgId: actor.orgId } },
    });
    if (!membership) throw new TRPCError({ code: "NOT_FOUND" });

    const history = await db.user.findUniqueOrThrow({
      where: { id: input.userId },
      select: {
        _count: {
          select: { assignedTasks: true, createdTasks: true, createdWigs: true, taskComments: true, meetingsStarted: true, auditLogs: true },
        },
      },
    });
    if (Object.values(history._count).some((n) => n > 0)) {
      throw new TRPCError({
        code: "BAD_REQUEST",
        message: "This person has work history, so they can't be deleted. Remove them from their teams instead.",
      });
    }
    await db.$transaction([
      db.notification.deleteMany({ where: { userId: input.userId } }),
      db.passwordResetToken.deleteMany({ where: { userId: input.userId } }),
      db.meetingAttendee.deleteMany({ where: { userId: input.userId } }),
      db.helpRequest.deleteMany({ where: { OR: [{ helperId: input.userId }, { requesterId: input.userId }] } }),
      db.teamMembership.deleteMany({ where: { userId: input.userId } }),
      db.orgMembership.deleteMany({ where: { userId: input.userId } }),
      db.user.delete({ where: { id: input.userId } }),
    ]);
    return { ok: true };
  }),

  createTeam: actorProcedure
    .input(
      z.object({
        name: z.string().trim().min(2).max(80),
        description: z.string().trim().max(500).optional(),
        leadId: z.string().optional(),
        deputyId: z.string().optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const { actor, db } = ctx;
      requireAdmin(actor);
      const base = slugify(input.name);
      let slug = base;
      for (let i = 2; await db.team.findUnique({ where: { slug } }); i++) slug = `${base}-${i}`;
      const team = await db.team.create({
        data: { name: input.name, slug, description: input.description || null, orgId: actor.orgId },
      });
      if (input.leadId) await placeOnTeam(db, actor.orgId, team.id, input.leadId, "LEAD");
      if (input.deputyId && input.deputyId !== input.leadId) await placeOnTeam(db, actor.orgId, team.id, input.deputyId, "DEPUTY");
      await auditLog({ db, actorUserId: actor.userId, entityType: "TEAM", entityId: team.id, action: "TEAM_CREATED", after: { name: team.name } });
      return team;
    }),

  archiveTeam: actorProcedure.input(z.object({ teamId: z.string() })).mutation(async ({ ctx, input }) => {
    const { actor, db } = ctx;
    requireAdmin(actor);
    const team = await db.team.findFirst({ where: { id: input.teamId, orgId: actor.orgId } });
    if (!team) throw new TRPCError({ code: "NOT_FOUND" });
    const active = await db.wIG.count({ where: { teamId: team.id, status: "ACTIVE" } });
    if (active > 0) throw new TRPCError({ code: "BAD_REQUEST", message: "Close this team's active goals first." });
    return db.team.update({ where: { id: team.id }, data: { archivedAt: new Date() } });
  }),
});

/** One MD and one MD Assistant per organization. */
async function assertRoleFree(
  db: import("@/generated/prisma/client").PrismaClient,
  orgId: string,
  role: z.infer<typeof orgRole>,
  exceptUserId?: string,
) {
  if (role !== "MD" && role !== "MD_ASSISTANT") return;
  const holder = await db.orgMembership.findFirst({
    where: { orgId, role, userId: exceptUserId ? { not: exceptUserId } : undefined },
    include: { user: { select: { name: true } } },
  });
  if (holder) {
    throw new TRPCError({
      code: "CONFLICT",
      message: `${holder.user.name} is already the ${role === "MD" ? "MD" : "MD Assistant"}. Change their role first.`,
    });
  }
}
