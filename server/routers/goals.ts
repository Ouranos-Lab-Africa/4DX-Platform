import { z } from "zod";
import { TRPCError } from "@trpc/server";
import type { PrismaClient } from "@/generated/prisma/client";
import { router, actorProcedure } from "../trpc";
import { tellAboutGoal } from "../tellApps";
import { type Actor, canViewTeam, isOrgLeader, managesTeam, visibleTaskWhere } from "../access";
import { settleQuestions, askAboutNumber, companyConfirmers, confirmChanges, fromAndTo, mayCheckResult, passesUp, readyToCheck, setGoalValue, teamConfirmer } from "../goalNumbers";
import { auditLog } from "../audit";
import { notify } from "../notify";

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

/** A team goal can't add up team goals, and whoever confirms a goal has to be able to see it. */
async function assertSource(db: PrismaClient, actor: Actor, teamId: string | null, source: string | undefined, confirmerId: string | null | undefined) {
  if (teamId && source === "TEAM_GOALS") throw new TRPCError({ code: "BAD_REQUEST", message: "Only company goals can add up team goals." });
  if (!confirmerId) return;
  const ok = teamId
    ? await db.teamMembership.findUnique({ where: { userId_teamId: { userId: confirmerId, teamId } } })
    : (await companyConfirmers(db, actor.orgId)).people.some((p) => p.id === confirmerId);
  if (!ok) throw new TRPCError({ code: "BAD_REQUEST", message: teamId ? "Choose someone on the team to confirm it." : "Choose the MD, the MD Assistant or a Team Lead to confirm it." });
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

async function isConfirmer(db: PrismaClient, actor: Actor, wig: { teamId: string | null; confirmerId: string | null }) {
  if (wig.teamId === null) return (await companyConfirmers(db, actor.orgId)).resolve(wig.confirmerId)?.id === actor.userId;
  const members = await db.teamMembership.findMany({ where: { teamId: wig.teamId }, select: { role: true, user: { select: { id: true, name: true } } } });
  return teamConfirmer(wig.confirmerId, members)?.id === actor.userId;
}

const wigFields = {
  title: z.string().trim().min(3, "Describe the goal.").max(200),
  description: z.string().trim().max(2000).optional().nullable(),
  fromValue: z.number(),
  toValue: z.number(),
  unit: z.string().trim().min(1, "What is being measured? e.g. clients, ₦M, %").max(40),
  deadline: z.coerce.date(),
};

const sourceFields = {
  source: z.enum(["CONFIRM", "TASKS", "TEAM_GOALS"]).optional(),
  confirmerId: z.string().nullable().optional(),
  addsToParent: z.boolean().optional(),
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
        ...sourceFields,
        teamId: z.string().nullable(),
        parentWigId: z.string().optional().nullable(),
        currentValue: z.number().optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const { actor, db } = ctx;
      assertCanManageWig(actor, { teamId: input.teamId });
      await assertSource(db, actor, input.teamId, input.source, input.confirmerId);

      if (input.toValue === input.fromValue) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "The start and the target are the same number. Change one of them." });
      }
      if (input.deadline <= new Date()) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "That day has passed. Pick a later day." });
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
          source: input.source,
          confirmerId: input.confirmerId || null,
          addsToParent: input.addsToParent,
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
        ...sourceFields,
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const { actor, db } = ctx;
      const wig = await loadWig(db, actor, input.id);
      assertCanManageWig(actor, wig);
      await assertSource(db, actor, wig.teamId, input.source, input.confirmerId);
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
          source: input.source,
          confirmerId: input.confirmerId,
          addsToParent: input.addsToParent,
        },
      });
    }),

  /** Type the number: a weekly confirmation, or a correction to one that moves by itself. */
  updateWigValue: actorProcedure
    .input(z.object({ id: z.string(), currentValue: z.number() }))
    .mutation(async ({ ctx, input }) => {
      const wig = await loadWig(ctx.db, ctx.actor, input.id);
      if (wig.status !== "ACTIVE") throw new TRPCError({ code: "BAD_REQUEST", message: "This goal is closed, so its number can't change any more." });
      if (wig.source !== "CONFIRM" || !(await isConfirmer(ctx.db, ctx.actor, wig))) assertCanManageWig(ctx.actor, wig);
      await setGoalValue(ctx.db, wig.id, input.currentValue, ctx.actor);
      await settleQuestions(ctx.db, ctx.actor, wig.id);
      if (wig.parentWigId && !isOrgLeader(ctx.actor)) await askAboutNumber(ctx.db, ctx.actor, wig.parentWigId);
      return { ok: true };
    }),

  /** "Yes, that's right": this person vouches for the changes they were shown. */
  confirmNumber: actorProcedure
    .input(z.object({ id: z.string(), changes: z.array(z.string()).min(1).max(500) }))
    .mutation(async ({ ctx, input }) => {
      const { actor, db } = ctx;
      const wig = await loadWig(db, actor, input.id);
      if (!mayCheckResult(actor, wig)) throw new TRPCError({ code: "FORBIDDEN", message: "Only whoever runs this goal can confirm its number." });
      const shown = await db.goalEntry.findMany({ where: { id: { in: input.changes }, wigId: wig.id, needsCheck: true }, select: { id: true, delta: true, viaWigId: true, task: { select: { outcome: true } } } });
      const ready = shown.filter(readyToCheck);
      if (ready.length === 0) throw new TRPCError({ code: "BAD_REQUEST", message: "Someone has already dealt with this." });
      const settled = await confirmChanges(db, wig.id, ready.map((e) => e.id), actor);
      await settleQuestions(db, actor, wig.id);
      for (const task of settled) {
        await notify(db, { userIds: [task.assigneeId], type: "TASK_APPROVED", excludeUserId: actor.userId, payload: { title: `Confirmed: ${task.title}`, body: `It counts toward “${wig.title}”.`, link: `/dashboard?task=${task.id}` } });
      }
      if (wig.parentWigId && !isOrgLeader(actor)) await askAboutNumber(db, actor, wig.parentWigId);
      return { ok: true };
    }),

  /** Who can be asked to confirm a goal's number, and who is by default. */
  confirmers: actorProcedure.input(z.object({ teamId: z.string().nullable() })).query(async ({ ctx, input }) => {
    const { actor, db } = ctx;
    assertCanManageWig(actor, input);
    if (input.teamId === null) {
      const c = await companyConfirmers(db, actor.orgId);
      return { people: c.people, usual: c.resolve(null) };
    }
    const members = await db.teamMembership.findMany({ where: { teamId: input.teamId }, select: { role: true, user: { select: { id: true, name: true } } }, orderBy: { user: { name: "asc" } } });
    return { people: members.map((m) => m.user), usual: teamConfirmer(null, members) };
  }),

  /** What moved this goal's number, newest first. Titles of tasks the viewer can't open are left out. */
  history: actorProcedure.input(z.object({ wigId: z.string() })).query(async ({ ctx, input }) => {
    const { actor, db } = ctx;
    const wig = await loadWig(db, actor, input.wigId);
    const allowed = wig.teamId ? canViewTeam(actor, wig.teamId) : isOrgLeader(actor) || actor.leadTeamIds.length > 0 || actor.orgRole === "ADMIN";
    if (!allowed) throw new TRPCError({ code: "FORBIDDEN" });
    const entries = await db.goalEntry.findMany({
      where: { wigId: wig.id },
      orderBy: [{ needsCheck: "desc" }, { createdAt: "desc" }],
      take: 100,
      include: { user: { select: { id: true, name: true } }, task: { select: { id: true, title: true, outcome: true, resultNote: true } }, viaWig: { select: { title: true, team: { select: { name: true } } } } },
    });
    const feeding = await db.wIG.findMany({ where: { parentWigId: wig.id, status: "ACTIVE" }, select: { id: true, unit: true, addsToParent: true, team: { select: { name: true } } } });
    const from = [wig.id, ...feeding.filter((c) => passesUp(c, wig)).map((c) => c.id)];
    const coming = await db.task.findMany({
      where: { wigId: { in: from }, status: { in: ["TODO", "IN_PROGRESS", "BLOCKED"] } },
      orderBy: { createdAt: "asc" },
      take: 50,
      select: { id: true, title: true, status: true, countValue: true, createdAt: true, assignee: { select: { id: true, name: true } }, wig: { select: { team: { select: { name: true } } } } },
    });
    const visible = await db.task.findMany({
      where: { AND: [{ id: { in: [...coming.map((t) => t.id), ...entries.flatMap((e) => (e.taskId ? [e.taskId] : []))] } }, visibleTaskWhere(actor)] },
      select: { id: true },
    });
    const canOpen = new Set(visible.map((t) => t.id));
    const unchecked = entries.filter((e) => e.needsCheck);
    const mayConfirm = wig.status === "ACTIVE" && mayCheckResult(actor, wig);
    return {
      title: wig.title,
      unit: wig.unit,
      fromValue: wig.fromValue,
      toValue: wig.toValue,
      currentValue: wig.currentValue,
      source: wig.source,
      ...fromAndTo(wig.currentValue, unchecked),
      canConfirm: mayConfirm && unchecked.some(readyToCheck),
      coming: coming.map((t) => ({
        id: t.id,
        canOpen: canOpen.has(t.id),
        title: canOpen.has(t.id) ? t.title : null,
        stuck: t.status === "BLOCKED",
        countValue: t.countValue,
        createdAt: t.createdAt,
        assignee: t.assignee,
        team: t.wig?.team?.name ?? null,
      })),
      entries: entries.map((e) => ({
        id: e.id,
        delta: e.delta,
        createdAt: e.createdAt,
        user: e.user,
        team: e.viaWig?.team?.name ?? null,
        byHand: !e.task,
        needsCheck: e.needsCheck,
        ready: readyToCheck(e),
        checkedBy: e.checkedBy,
        note: e.task && canOpen.has(e.task.id) ? e.task.resultNote : null,
        canSendBack: mayConfirm && e.needsCheck && readyToCheck(e) && Boolean(e.task),
        taskId: e.task && canOpen.has(e.task.id) ? e.task.id : null,
        title: e.task && canOpen.has(e.task.id) ? e.task.title : null,
      })),
    };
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
      await tellAboutGoal(db, "goal.closed", wig.id).catch((error) => console.error("[apps] failed to note a goal", error));
      return closed;
    }),

  createLeadMeasure: actorProcedure
    .input(z.object({ wigId: z.string(), ...lmFields }))
    .mutation(async ({ ctx, input }) => {
      const { actor, db } = ctx;
      const wig = await loadWig(db, actor, input.wigId);
      assertCanManageWig(actor, wig);
      if (wig.status !== "ACTIVE") throw new TRPCError({ code: "BAD_REQUEST", message: "This goal is closed, so its number can't change any more." });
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
