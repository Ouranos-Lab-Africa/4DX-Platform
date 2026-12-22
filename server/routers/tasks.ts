import { z } from "zod";
import { TRPCError } from "@trpc/server";
import type { Prisma, PrismaClient, TaskStatus } from "@/generated/prisma/client";
import { router, actorProcedure } from "../trpc";
import {
  type Actor,
  approvalQueueWhere,
  approversFor,
  assignMode,
  canApproveTask,
  isOrgLeader,
  loadProfile,
  visibleTaskWhere,
} from "../access";
import { notify } from "../notify";
import { syncTaskResult, takeBackBeforeDelete } from "../goalNumbers";

const OPEN: TaskStatus[] = ["TODO", "IN_PROGRESS", "BLOCKED"];

export const taskListInclude = {
  assignee: { select: { id: true, name: true } },
  createdBy: { select: { id: true, name: true } },
  leadMeasure: { select: { id: true, name: true, unit: true } },
  wig: { select: { id: true, title: true, unit: true } },
  parentTask: { select: { id: true, title: true } },
  subTasks: { select: { status: true } },
  helpRequests: { where: { status: "OPEN" }, select: { id: true, helper: { select: { id: true, name: true } } } },
  _count: { select: { comments: true } },
} satisfies Prisma.TaskInclude;

const taskLink = (id: string) => `/dashboard?task=${id}`;

async function findVisibleTask(db: PrismaClient, actor: Actor, id: string) {
  const task = await db.task.findFirst({ where: { AND: [{ id }, visibleTaskWhere(actor)] } });
  if (!task) throw new TRPCError({ code: "NOT_FOUND", message: "Task not found." });
  return task;
}

/** Lead measures a task for `assigneeId`, created by `actor`, may count toward. */
async function linkableLeadMeasures(db: PrismaClient, actor: Actor, assigneeId: string) {
  const assigneeTeams = await db.teamMembership.findMany({
    where: { userId: assigneeId, team: { archivedAt: null } },
    select: { teamId: true },
  });
  const teamIds = [...new Set([...assigneeTeams.map((t) => t.teamId), ...actor.managedTeamIds])];
  return db.leadMeasure.findMany({
    where: {
      archivedAt: null,
      wig: {
        orgId: actor.orgId,
        status: "ACTIVE",
        OR: [{ teamId: { in: teamIds } }, ...(isOrgLeader(actor) ? [{ teamId: null }] : [])],
      },
    },
    orderBy: [{ wig: { createdAt: "asc" } }, { createdAt: "asc" }],
    select: {
      id: true,
      name: true,
      unit: true,
      wig: { select: { id: true, title: true, team: { select: { id: true, name: true } } } },
    },
  });
}

/** Goals that move by themselves, which a task for `assigneeId` may count toward. */
async function linkableGoals(db: PrismaClient, actor: Actor, assigneeId: string) {
  const assigneeTeams = await db.teamMembership.findMany({ where: { userId: assigneeId, team: { archivedAt: null } }, select: { teamId: true } });
  const teamIds = [...new Set([...assigneeTeams.map((t) => t.teamId), ...actor.managedTeamIds])];
  return db.wIG.findMany({
    where: { orgId: actor.orgId, status: "ACTIVE", source: "TASKS", OR: [{ teamId: { in: teamIds } }, ...(isOrgLeader(actor) ? [{ teamId: null }] : [])] },
    orderBy: { createdAt: "asc" },
    select: { id: true, title: true, unit: true, team: { select: { id: true, name: true } } },
  });
}

async function assertGoalLinkable(db: PrismaClient, actor: Actor, assigneeId: string, wigId: string | null | undefined) {
  if (!wigId) return;
  const allowed = await linkableGoals(db, actor, assigneeId);
  if (!allowed.some((g) => g.id === wigId)) throw new TRPCError({ code: "BAD_REQUEST", message: "This person's task can't count toward that goal." });
}

async function assertLinkable(db: PrismaClient, actor: Actor, assigneeId: string, leadMeasureId: string | null | undefined) {
  if (!leadMeasureId) return;
  const allowed = await linkableLeadMeasures(db, actor, assigneeId);
  if (!allowed.some((lm) => lm.id === leadMeasureId)) {
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: "That weekly target isn't available for this person's task.",
    });
  }
}

/** A parent task follows its sub-tasks: done when all are done, reopened otherwise. */
async function syncParent(db: PrismaClient, parentTaskId: string | null) {
  if (!parentTaskId) return;
  const parent = await db.task.findUnique({
    where: { id: parentTaskId },
    include: { subTasks: { select: { status: true } } },
  });
  if (!parent) return;
  const live = parent.subTasks.filter((s) => s.status !== "DECLINED");
  if (live.length === 0) return;
  const allDone = live.every((s) => s.status === "DONE");

  if (allDone && parent.status !== "DONE") {
    await db.task.update({ where: { id: parent.id }, data: { status: "DONE", completedAt: new Date() } });
    await syncTaskResult(db, parent.id);
    await notify(db, {
      userIds: [parent.createdById, parent.assigneeId],
      type: "TASK_DONE",
      payload: { title: `Done: ${parent.title}`, body: "All sub-tasks are complete.", link: taskLink(parent.id) },
    });
  } else if (!allDone && parent.status === "DONE") {
    await db.task.update({ where: { id: parent.id }, data: { status: "IN_PROGRESS", completedAt: null } });
    await syncTaskResult(db, parent.id);
  }
}

function permissionsFor(
  actor: Actor,
  task: { createdById: string; assigneeId: string; status: TaskStatus; parentTaskId: string | null },
  canApprove: boolean,
  hasSubTasks: boolean,
) {
  const isAssignee = task.assigneeId === actor.userId;
  const isCreator = task.createdById === actor.userId;
  const live = !["AWAITING_APPROVAL", "DECLINED"].includes(task.status);
  return {
    canEdit: isCreator,
    canDelete: isCreator,
    canChangeStatus: isAssignee && live,
    canMarkDone: isAssignee && live && !hasSubTasks,
    canApprove,
    canAddSubTasks: isAssignee && live && task.parentTaskId === null && task.status !== "DONE",
    canAskForHelp: isAssignee && live && task.status !== "DONE",
  };
}

const taskInput = {
  title: z.string().trim().min(1, "Give the task a title.").max(200),
  description: z.string().trim().max(5000).optional().nullable(),
  deadline: z.coerce.date().optional().nullable(),
  leadMeasureId: z.string().optional().nullable(),
  wigId: z.string().optional().nullable(),
  countValue: z.number().positive().max(100000).optional(),
};

export const tasksRouter = router({
  list: actorProcedure
    .input(
      z.object({
        view: z.enum(["mine", "team", "person", "blocked", "approvals", "sent", "all"]).default("mine"),
        teamId: z.string().optional(),
        personId: z.string().optional(),
        leadMeasureId: z.string().optional(),
        showDone: z.boolean().default(false),
      }),
    )
    .query(async ({ ctx, input }) => {
      const { actor } = ctx;
      const and: Prisma.TaskWhereInput[] = [visibleTaskWhere(actor)];

      switch (input.view) {
        case "mine":
          and.push({ assigneeId: actor.userId });
          break;
        case "team":
          if (input.teamId) and.push({ assignee: { teamMemberships: { some: { teamId: input.teamId } } } });
          else if (!isOrgLeader(actor))
            and.push({ assignee: { teamMemberships: { some: { teamId: { in: actor.managedTeamIds } } } } });
          break;
        case "person":
          if (input.personId) and.push({ assigneeId: input.personId });
          break;
        case "blocked":
          and.push({ status: "BLOCKED" });
          break;
        case "approvals":
          and.push(approvalQueueWhere(actor));
          break;
        case "sent":
          and.push({ createdById: actor.userId, assigneeId: { not: actor.userId } });
          break;
        case "all":
          break;
      }
      if (input.leadMeasureId) and.push({ leadMeasureId: input.leadMeasureId });
      if (input.view !== "approvals") {
        and.push(
          input.showDone
            ? { status: "DONE" }
            : input.view === "sent"
              ? { status: { not: "DONE" } }
              : { status: { in: OPEN } },
        );
      }

      return ctx.db.task.findMany({
        where: { AND: and },
        include: taskListInclude,
        orderBy: input.showDone
          ? [{ completedAt: "desc" }]
          : [{ deadline: { sort: "asc", nulls: "last" } }, { createdAt: "desc" }],
        take: 300,
      });
    }),

  get: actorProcedure.input(z.object({ id: z.string() })).query(async ({ ctx, input }) => {
    const { actor } = ctx;
    const task = await ctx.db.task.findFirst({
      where: { AND: [{ id: input.id }, visibleTaskWhere(actor)] },
      include: {
        ...taskListInclude,
        approvedBy: { select: { id: true, name: true } },
        leadMeasure: { select: { id: true, name: true, unit: true, wig: { select: { title: true } } } },
        subTasks: {
          include: { assignee: { select: { id: true, name: true } } },
          orderBy: { createdAt: "asc" },
        },
        comments: {
          include: { author: { select: { id: true, name: true } } },
          orderBy: { createdAt: "asc" },
        },
        helpRequests: {
          include: {
            helper: { select: { id: true, name: true } },
            requester: { select: { id: true, name: true } },
          },
          orderBy: { createdAt: "desc" },
        },
      },
    });
    if (!task) throw new TRPCError({ code: "NOT_FOUND", message: "Task not found." });

    const canApprove = await canApproveTask(ctx.db, actor, task);
    return {
      ...task,
      permissions: permissionsFor(actor, task, canApprove, task.subTasks.length > 0),
    };
  }),

  /** Options for the "Counts toward" picker. */
  linkableLeadMeasures: actorProcedure
    .input(z.object({ assigneeId: z.string().optional() }))
    .query(({ ctx, input }) => linkableLeadMeasures(ctx.db, ctx.actor, input.assigneeId ?? ctx.actor.userId)),

  /** Goals for the same picker. */
  linkableGoals: actorProcedure
    .input(z.object({ assigneeId: z.string().optional() }))
    .query(({ ctx, input }) => linkableGoals(ctx.db, ctx.actor, input.assigneeId ?? ctx.actor.userId)),

  create: actorProcedure
    .input(
      z.object({
        ...taskInput,
        assigneeId: z.string().optional(),
        parentTaskId: z.string().optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const { actor, db } = ctx;
      if (actor.orgRole === "ADMIN" && actor.teams.length === 0) {
        throw new TRPCError({ code: "FORBIDDEN", message: "Admins set up the organization and don't hold tasks." });
      }

      const assigneeId = input.assigneeId ?? actor.userId;
      const target = await loadProfile(db, actor.orgId, assigneeId);
      if (!target) throw new TRPCError({ code: "NOT_FOUND", message: "That person isn't in your organization." });

      const mode = assignMode(actor, target);
      if (!mode) {
        throw new TRPCError({ code: "FORBIDDEN", message: "You can't assign tasks to this person." });
      }

      if (input.parentTaskId) {
        const parent = await findVisibleTask(db, actor, input.parentTaskId);
        if (parent.assigneeId !== actor.userId) {
          throw new TRPCError({ code: "FORBIDDEN", message: "Only the person doing a task can break it down." });
        }
        if (parent.parentTaskId) {
          throw new TRPCError({ code: "BAD_REQUEST", message: "Sub-tasks can't have their own sub-tasks." });
        }
        if (parent.status === "DONE") {
          throw new TRPCError({ code: "BAD_REQUEST", message: "This task is already done." });
        }
      }

      await assertLinkable(db, actor, assigneeId, input.leadMeasureId);
      await assertGoalLinkable(db, actor, assigneeId, input.wigId);

      const status: TaskStatus = mode === "APPROVAL" ? "AWAITING_APPROVAL" : "TODO";
      const task = await db.task.create({
        data: {
          orgId: actor.orgId,
          title: input.title,
          description: input.description || null,
          deadline: input.deadline ?? null,
          leadMeasureId: input.wigId ? null : input.leadMeasureId || null,
          wigId: input.wigId || null,
          countValue: input.countValue ?? 1,
          assigneeId,
          createdById: actor.userId,
          parentTaskId: input.parentTaskId ?? null,
          status,
        },
        include: taskListInclude,
      });

      if (input.parentTaskId) {
        await db.task.updateMany({
          where: { id: input.parentTaskId, status: "TODO" },
          data: { status: "IN_PROGRESS" },
        });
      }

      if (mode === "DIRECT") {
        await notify(db, {
          userIds: [assigneeId],
          type: "TASK_ASSIGNED",
          email: true,
          payload: {
            title: `${actor.name} gave you a task: ${task.title}`,
            body: [task.description, task.deadline ? `Due ${task.deadline.toDateString()}` : null]
              .filter(Boolean)
              .join("\n\n"),
            link: taskLink(task.id),
          },
        });
      } else if (mode === "APPROVAL") {
        await notify(db, {
          userIds: await approversFor(db, assigneeId),
          type: "TASK_APPROVAL_NEEDED",
          email: true,
          excludeUserId: actor.userId,
          payload: {
            title: `${actor.name} wants to give ${task.assignee.name} a task`,
            body: `"${task.title}" needs your approval before it reaches them.`,
            link: "/dashboard",
          },
        });
      }

      return task;
    }),

  update: actorProcedure
    .input(
      z.object({
        id: z.string(),
        title: taskInput.title.optional(),
        description: taskInput.description,
        deadline: taskInput.deadline,
        leadMeasureId: taskInput.leadMeasureId,
        wigId: taskInput.wigId,
        countValue: taskInput.countValue,
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const task = await findVisibleTask(ctx.db, ctx.actor, input.id);
      if (task.createdById !== ctx.actor.userId) {
        throw new TRPCError({ code: "FORBIDDEN", message: "Only the person who created this task can edit it." });
      }
      if (input.leadMeasureId !== undefined) {
        await assertLinkable(ctx.db, ctx.actor, task.assigneeId, input.leadMeasureId);
      }
      // Keeping the goal it already has is always fine, even if that goal has closed since.
      if (input.wigId !== undefined && input.wigId !== task.wigId) await assertGoalLinkable(ctx.db, ctx.actor, task.assigneeId, input.wigId);
      const updated = await ctx.db.task.update({
        where: { id: task.id },
        data: {
          title: input.title,
          description: input.description === undefined ? undefined : input.description || null,
          deadline: input.deadline,
          leadMeasureId: input.wigId ? null : input.leadMeasureId === undefined ? undefined : input.leadMeasureId || null,
          wigId: input.leadMeasureId ? null : input.wigId === undefined ? undefined : input.wigId || null,
          countValue: input.countValue,
        },
      });
      await syncTaskResult(ctx.db, task.id);
      return updated;
    }),

  setStatus: actorProcedure
    .input(
      z.object({
        id: z.string(),
        status: z.enum(["TODO", "IN_PROGRESS", "BLOCKED", "DONE"]),
        help: z.object({ helperId: z.string(), message: z.string().trim().min(1).max(2000) }).optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const { actor, db } = ctx;
      const task = await findVisibleTask(db, actor, input.id);
      if (task.assigneeId !== actor.userId) {
        throw new TRPCError({ code: "FORBIDDEN", message: "Only the person doing the task can change its status." });
      }
      if (task.status === "AWAITING_APPROVAL" || task.status === "DECLINED") {
        throw new TRPCError({ code: "BAD_REQUEST", message: "This task hasn't been approved." });
      }
      if (input.status === "DONE") {
        const pending = await db.task.count({
          where: { parentTaskId: task.id, status: { notIn: ["DONE", "DECLINED"] } },
        });
        if (pending > 0) {
          throw new TRPCError({
            code: "BAD_REQUEST",
            message: "This task finishes automatically when all its sub-tasks are done.",
          });
        }
      }

      const updated = await db.task.update({
        where: { id: task.id },
        data: {
          status: input.status,
          completedAt: input.status === "DONE" ? (task.completedAt ?? new Date()) : null,
        },
        include: taskListInclude,
      });

      if (input.status !== "BLOCKED" && task.status === "BLOCKED") {
        await db.helpRequest.updateMany({
          where: { taskId: task.id, status: "OPEN" },
          data: { status: "RESOLVED", resolvedAt: new Date() },
        });
      }
      if (input.status === "BLOCKED" && input.help) {
        await createHelpRequest(db, actor, task, input.help.helperId, input.help.message);
      }
      if (input.status === "DONE" && task.createdById !== actor.userId) {
        await notify(db, {
          userIds: [task.createdById],
          type: "TASK_DONE",
          payload: { title: `${actor.name} finished: ${task.title}`, link: taskLink(task.id) },
        });
      }
      if (input.status === "DONE" || task.status === "DONE") {
        await syncTaskResult(db, task.id);
        await syncParent(db, task.parentTaskId);
      }

      return updated;
    }),

  delete: actorProcedure.input(z.object({ id: z.string() })).mutation(async ({ ctx, input }) => {
    const task = await findVisibleTask(ctx.db, ctx.actor, input.id);
    if (task.createdById !== ctx.actor.userId) {
      throw new TRPCError({ code: "FORBIDDEN", message: "Only the person who created this task can delete it." });
    }
    await takeBackBeforeDelete(ctx.db, task.id);
    await ctx.db.task.delete({ where: { id: task.id } });
    await syncParent(ctx.db, task.parentTaskId);
    return { ok: true };
  }),

  approve: actorProcedure.input(z.object({ id: z.string() })).mutation(async ({ ctx, input }) => {
    const { actor, db } = ctx;
    const task = await findVisibleTask(db, actor, input.id);
    if (!(await canApproveTask(db, actor, task))) {
      throw new TRPCError({ code: "FORBIDDEN", message: "You can't approve this task." });
    }
    const updated = await db.task.update({
      where: { id: task.id },
      data: { status: "TODO", approvedById: actor.userId, approvedAt: new Date() },
    });
    await notify(db, {
      userIds: [task.assigneeId],
      type: "TASK_ASSIGNED",
      email: true,
      payload: { title: `New task: ${task.title}`, body: task.description ?? undefined, link: taskLink(task.id) },
    });
    await notify(db, {
      userIds: [task.createdById],
      type: "TASK_APPROVED",
      excludeUserId: actor.userId,
      payload: { title: `${actor.name} approved your task: ${task.title}`, link: taskLink(task.id) },
    });
    return updated;
  }),

  decline: actorProcedure
    .input(z.object({ id: z.string(), reason: z.string().trim().min(1, "Say why.").max(1000) }))
    .mutation(async ({ ctx, input }) => {
      const { actor, db } = ctx;
      const task = await findVisibleTask(db, actor, input.id);
      if (!(await canApproveTask(db, actor, task))) {
        throw new TRPCError({ code: "FORBIDDEN", message: "You can't decline this task." });
      }
      const updated = await db.task.update({
        where: { id: task.id },
        data: { status: "DECLINED", declineReason: input.reason, approvedById: actor.userId, approvedAt: new Date() },
      });
      await notify(db, {
        userIds: [task.createdById],
        type: "TASK_DECLINED",
        email: true,
        payload: { title: `${actor.name} declined: ${task.title}`, body: input.reason, link: taskLink(task.id) },
      });
      await syncParent(db, task.parentTaskId);
      return updated;
    }),

  comment: actorProcedure
    .input(z.object({ id: z.string(), body: z.string().trim().min(1).max(5000) }))
    .mutation(async ({ ctx, input }) => {
      const { actor, db } = ctx;
      const task = await findVisibleTask(db, actor, input.id);
      const comment = await db.taskComment.create({
        data: { taskId: task.id, authorId: actor.userId, body: input.body },
      });
      const helpers = await db.helpRequest.findMany({
        where: { taskId: task.id, status: "OPEN" },
        select: { helperId: true },
      });
      await notify(db, {
        userIds: [task.assigneeId, task.createdById, ...helpers.map((h) => h.helperId)],
        type: "TASK_COMMENT",
        excludeUserId: actor.userId,
        payload: { title: `${actor.name} commented on: ${task.title}`, body: input.body, link: taskLink(task.id) },
      });
      return comment;
    }),

  requestHelp: actorProcedure
    .input(z.object({ id: z.string(), helperId: z.string(), message: z.string().trim().min(1).max(2000) }))
    .mutation(async ({ ctx, input }) => {
      const { actor, db } = ctx;
      const task = await findVisibleTask(db, actor, input.id);
      if (task.assigneeId !== actor.userId) {
        throw new TRPCError({ code: "FORBIDDEN", message: "Only the person doing the task can ask for help." });
      }
      if (task.status !== "BLOCKED") {
        await db.task.update({ where: { id: task.id }, data: { status: "BLOCKED", completedAt: null } });
        await syncTaskResult(db, task.id);
      }
      return createHelpRequest(db, actor, task, input.helperId, input.message);
    }),

  resolveHelp: actorProcedure.input(z.object({ helpRequestId: z.string() })).mutation(async ({ ctx, input }) => {
    const { actor, db } = ctx;
    const request = await db.helpRequest.findUnique({
      where: { id: input.helpRequestId },
      include: { task: { select: { id: true, title: true, orgId: true } } },
    });
    if (!request || request.task.orgId !== actor.orgId) throw new TRPCError({ code: "NOT_FOUND" });
    if (request.helperId !== actor.userId && request.requesterId !== actor.userId) {
      throw new TRPCError({ code: "FORBIDDEN", message: "This isn't your help request." });
    }
    await db.helpRequest.update({
      where: { id: request.id },
      data: { status: "RESOLVED", resolvedAt: new Date() },
    });
    await notify(db, {
      userIds: [request.requesterId, request.helperId],
      type: "HELP_RESOLVED",
      excludeUserId: actor.userId,
      payload: {
        title: `${actor.name} marked the help request as sorted: ${request.task.title}`,
        body: actor.userId === request.helperId ? "The task is still marked as stuck. Open it and press “I'm moving again” when you are." : undefined,
        link: taskLink(request.task.id),
      },
    });
    return { ok: true };
  }),

  /** "+ Log" on a lead measure: a completed, linked task for work done without one. */
  quickLog: actorProcedure
    .input(
      z.object({
        leadMeasureId: z.string().optional(),
        wigId: z.string().optional(),
        amount: z.number().positive().max(100000),
        note: z.string().trim().max(500).optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const { actor, db } = ctx;
      if (Boolean(input.leadMeasureId) === Boolean(input.wigId)) throw new TRPCError({ code: "BAD_REQUEST", message: "Pick one thing for it to count toward." });
      await assertLinkable(db, actor, actor.userId, input.leadMeasureId);
      await assertGoalLinkable(db, actor, actor.userId, input.wigId);
      const lm = input.leadMeasureId
        ? await db.leadMeasure.findUniqueOrThrow({ where: { id: input.leadMeasureId }, select: { name: true, unit: true } })
        : await db.wIG.findUniqueOrThrow({ where: { id: input.wigId! }, select: { title: true, unit: true } }).then((w) => ({ name: w.title, unit: w.unit }));
      const now = new Date();
      const task = await db.task.create({
        data: {
          orgId: actor.orgId,
          title: input.note || `Logged ${input.amount} ${lm.unit} — ${lm.name}`,
          leadMeasureId: input.leadMeasureId ?? null,
          wigId: input.wigId ?? null,
          countValue: input.amount,
          assigneeId: actor.userId,
          createdById: actor.userId,
          status: "DONE",
          completedAt: now,
        },
      });
      await syncTaskResult(db, task.id);
      return task;
    }),
});

async function createHelpRequest(
  db: PrismaClient,
  actor: Actor,
  task: { id: string; title: string },
  helperId: string,
  message: string,
) {
  if (helperId === actor.userId) {
    throw new TRPCError({ code: "BAD_REQUEST", message: "Pick someone other than yourself." });
  }
  const helper = await db.orgMembership.findUnique({
    where: { userId_orgId: { userId: helperId, orgId: actor.orgId } },
  });
  if (!helper) throw new TRPCError({ code: "NOT_FOUND", message: "That person isn't in your organization." });

  const request = await db.helpRequest.create({
    data: { taskId: task.id, requesterId: actor.userId, helperId, message },
  });
  await notify(db, {
    userIds: [helperId],
    type: "HELP_REQUESTED",
    email: true,
    payload: { title: `${actor.name} needs your help: ${task.title}`, body: message, link: taskLink(task.id) },
  });
  return request;
}
