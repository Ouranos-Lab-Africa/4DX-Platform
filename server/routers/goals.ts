import { z } from "zod";
import { TRPCError } from "@trpc/server";
import type { PrismaClient } from "@/generated/prisma/client";
import { router, actorProcedure } from "../trpc";
import { type Actor, canViewTeam, isOrgLeader, managesTeam } from "../access";
import { auditLog } from "../audit";

export const MAX_ACTIVE_WIGS = 3;

async function loadWig(db: PrismaClient, actor: Actor, wigId: string) {
  const wig = await db.wIG.findFirst({ where: { id: wigId, orgId: actor.orgId } });
  if (!wig) throw new TRPCError({ code: "NOT_FOUND", message: "Goal not found." });
  return wig;
}

/** Org goals: MD / Assistant. Team goals: that team's Lead / Deputy. */
function assertCanManageWig(actor: Actor, wig: { teamId: string | null }) {
  const allowed = wig.teamId === null ? isOrgLeader(actor) : managesTeam(actor, wig.teamId);
  if (!allowed) {
    throw new TRPCError({
      code: "FORBIDDEN",
      message:
        wig.teamId === null
          ? "Only the MD or MD Assistant can change company goals."
          : "Only the Team Lead or Deputy can change team goals.",
    });
  }
}

async function assertParentLeadMeasure(db: PrismaClient, wig: { parentWigId: string | null }, parentLeadMeasureId?: string | null) {
  if (!parentLeadMeasureId) return;
  const parent = await db.leadMeasure.findFirst({
    where: { id: parentLeadMeasureId, archivedAt: null, wigId: wig.parentWigId ?? "__none__" },
  });
  if (!parent) {
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: "A team's weekly target can only count toward a target of the company goal it helps.",
    });
  }
}

const wigFields = {
  title: z.string().trim().min(3, "Describe the goal.").max(200),
  description: z.string().trim().max(2000).optional().nullable(),
  fromValue: z.number(),
  toValue: z.number(),
  unit: z.string().trim().min(1, "What is being measured? e.g. clients, ₦M, %").max(40),
  deadline: z.coerce.date(),
};

const lmFields = {
  name: z.string().trim().min(3).max(200),
  description: z.string().trim().max(2000).optional().nullable(),
  unit: z.string().trim().min(1).max(40),
  target: z.number().positive(),
  targetType: z.enum(["PER_PERSON", "TOTAL"]),
  parentLeadMeasureId: z.string().optional().nullable(),
};

export const goalsRouter = router({
  /** Active org goals with their lead measures (for MD screens and for teams picking what they support). */
  orgGoals: actorProcedure.query(({ ctx }) =>
    ctx.db.wIG.findMany({
      where: { orgId: ctx.actor.orgId, teamId: null, status: "ACTIVE" },
      orderBy: { createdAt: "asc" },
      include: { leadMeasures: { where: { archivedAt: null }, orderBy: { createdAt: "asc" } } },
    }),
  ),

  teamGoals: actorProcedure.input(z.object({ teamId: z.string() })).query(async ({ ctx, input }) => {
    if (!canViewTeam(ctx.actor, input.teamId)) throw new TRPCError({ code: "FORBIDDEN" });
    return ctx.db.wIG.findMany({
      where: { orgId: ctx.actor.orgId, teamId: input.teamId, status: "ACTIVE" },
      orderBy: { createdAt: "asc" },
      include: {
        parentWig: { select: { id: true, title: true } },
        leadMeasures: { where: { archivedAt: null }, orderBy: { createdAt: "asc" } },
      },
    });
  }),

  createWig: actorProcedure
    .input(
      z.object({
        ...wigFields,
        teamId: z.string().nullable(),
        parentWigId: z.string().optional().nullable(),
        currentValue: z.number().optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const { actor, db } = ctx;
      assertCanManageWig(actor, { teamId: input.teamId });

      if (input.toValue === input.fromValue) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "The target must be different from the starting value." });
      }
      if (input.deadline <= new Date()) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "The deadline must be in the future." });
      }

      if (input.teamId) {
        const team = await db.team.findFirst({ where: { id: input.teamId, orgId: actor.orgId, archivedAt: null } });
        if (!team) throw new TRPCError({ code: "NOT_FOUND", message: "Team not found." });
        if (!input.parentWigId) {
          throw new TRPCError({ code: "BAD_REQUEST", message: "Pick the company goal this team goal supports." });
        }
        const parent = await db.wIG.findFirst({
          where: { id: input.parentWigId, orgId: actor.orgId, teamId: null, status: "ACTIVE" },
        });
        if (!parent) throw new TRPCError({ code: "BAD_REQUEST", message: "That company goal isn't active." });
      }

      const active = await db.wIG.count({
        where: { orgId: actor.orgId, teamId: input.teamId, status: "ACTIVE" },
      });
      if (active >= MAX_ACTIVE_WIGS) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: `There can be at most ${MAX_ACTIVE_WIGS} active goals here. Close one before adding another.`,
        });
      }

      const wig = await db.wIG.create({
        data: {
          orgId: actor.orgId,
          teamId: input.teamId,
          parentWigId: input.teamId ? input.parentWigId : null,
          title: input.title,
          description: input.description || null,
          fromValue: input.fromValue,
          toValue: input.toValue,
          currentValue: input.currentValue ?? input.fromValue,
          unit: input.unit,
          deadline: input.deadline,
          createdByUserId: actor.userId,
        },
      });
      await auditLog({ db, actorUserId: actor.userId, entityType: "WIG", entityId: wig.id, action: "WIG_CREATED", after: { title: wig.title } });
      return wig;
    }),

  updateWig: actorProcedure
    .input(
      z.object({
        id: z.string(),
        title: wigFields.title.optional(),
        description: wigFields.description,
        fromValue: z.number().optional(),
        toValue: z.number().optional(),
        unit: wigFields.unit.optional(),
        deadline: z.coerce.date().optional(),
        parentWigId: z.string().optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const { actor, db } = ctx;
      const wig = await loadWig(db, actor, input.id);
      assertCanManageWig(actor, wig);
      if (input.parentWigId && wig.teamId) {
        const parent = await db.wIG.findFirst({
          where: { id: input.parentWigId, orgId: actor.orgId, teamId: null, status: "ACTIVE" },
        });
        if (!parent) throw new TRPCError({ code: "BAD_REQUEST", message: "That company goal isn't active." });
        if (parent.id !== wig.parentWigId) {
          // Feeding links only make sense within the supported company goal.
          await db.leadMeasure.updateMany({ where: { wigId: wig.id }, data: { parentLeadMeasureId: null } });
        }
      }
      return db.wIG.update({
        where: { id: wig.id },
        data: {
          title: input.title,
          description: input.description === undefined ? undefined : input.description || null,
          fromValue: input.fromValue,
          toValue: input.toValue,
          unit: input.unit,
          deadline: input.deadline,
          parentWigId: wig.teamId ? input.parentWigId : undefined,
        },
      });
    }),

  /** The lag number is updated by hand. */
  updateWigValue: actorProcedure
    .input(z.object({ id: z.string(), currentValue: z.number() }))
    .mutation(async ({ ctx, input }) => {
      const wig = await loadWig(ctx.db, ctx.actor, input.id);
      assertCanManageWig(ctx.actor, wig);
      return ctx.db.wIG.update({
        where: { id: wig.id },
        data: { currentValue: input.currentValue, valueUpdatedAt: new Date() },
      });
    }),

  closeWig: actorProcedure
    .input(z.object({ id: z.string(), status: z.enum(["ACHIEVED", "MISSED", "ABANDONED"]) }))
    .mutation(async ({ ctx, input }) => {
      const { actor, db } = ctx;
      const wig = await loadWig(db, actor, input.id);
      assertCanManageWig(actor, wig);
      if (wig.teamId === null) {
        const supporters = await db.wIG.count({ where: { parentWigId: wig.id, status: "ACTIVE" } });
        if (supporters > 0 && input.status === "ABANDONED") {
          throw new TRPCError({
            code: "BAD_REQUEST",
            message: `${supporters} team goal(s) still support this. Move or close them first.`,
          });
        }
      }
      const closed = await db.wIG.update({
        where: { id: wig.id },
        data: { status: input.status, closedAt: new Date() },
      });
      await auditLog({ db, actorUserId: actor.userId, entityType: "WIG", entityId: wig.id, action: "WIG_CLOSED", after: { status: input.status } });
      return closed;
    }),

  createLeadMeasure: actorProcedure
    .input(z.object({ wigId: z.string(), ...lmFields }))
    .mutation(async ({ ctx, input }) => {
      const { actor, db } = ctx;
      const wig = await loadWig(db, actor, input.wigId);
      assertCanManageWig(actor, wig);
      if (wig.status !== "ACTIVE") throw new TRPCError({ code: "BAD_REQUEST", message: "This goal is closed." });
      if (wig.teamId === null && input.parentLeadMeasureId) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "Company weekly targets don't count toward anything else." });
      }
      await assertParentLeadMeasure(db, wig, input.parentLeadMeasureId);
      return db.leadMeasure.create({
        data: {
          wigId: wig.id,
          name: input.name,
          description: input.description || null,
          unit: input.unit,
          target: input.target,
          targetType: input.targetType,
          parentLeadMeasureId: input.parentLeadMeasureId || null,
        },
      });
    }),

  updateLeadMeasure: actorProcedure
    .input(
      z.object({
        id: z.string(),
        name: lmFields.name.optional(),
        description: lmFields.description,
        unit: lmFields.unit.optional(),
        target: lmFields.target.optional(),
        targetType: lmFields.targetType.optional(),
        parentLeadMeasureId: lmFields.parentLeadMeasureId,
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const { actor, db } = ctx;
      const lm = await db.leadMeasure.findFirst({
        where: { id: input.id, wig: { orgId: actor.orgId } },
        include: { wig: true },
      });
      if (!lm) throw new TRPCError({ code: "NOT_FOUND", message: "Weekly target not found." });
      assertCanManageWig(actor, lm.wig);
      if (input.parentLeadMeasureId !== undefined) {
        if (lm.wig.teamId === null && input.parentLeadMeasureId) {
          throw new TRPCError({ code: "BAD_REQUEST", message: "Company weekly targets don't count toward anything else." });
        }
        await assertParentLeadMeasure(db, lm.wig, input.parentLeadMeasureId);
      }
      return db.leadMeasure.update({
        where: { id: lm.id },
        data: {
          name: input.name,
          description: input.description === undefined ? undefined : input.description || null,
          unit: input.unit,
          target: input.target,
          targetType: input.targetType,
          parentLeadMeasureId: input.parentLeadMeasureId === undefined ? undefined : input.parentLeadMeasureId || null,
        },
      });
    }),

  archiveLeadMeasure: actorProcedure.input(z.object({ id: z.string() })).mutation(async ({ ctx, input }) => {
    const { actor, db } = ctx;
    const lm = await db.leadMeasure.findFirst({
      where: { id: input.id, wig: { orgId: actor.orgId } },
      include: { wig: true },
    });
    if (!lm) throw new TRPCError({ code: "NOT_FOUND", message: "Weekly target not found." });
    assertCanManageWig(actor, lm.wig);
    await db.leadMeasure.updateMany({ where: { parentLeadMeasureId: lm.id }, data: { parentLeadMeasureId: null } });
    return db.leadMeasure.update({ where: { id: lm.id }, data: { archivedAt: new Date() } });
  }),
});
