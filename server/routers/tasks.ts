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
import { markSeen, notify, settleNotifications } from "../notify";
import { keepForUndo, putBack } from "../undo";
import { syncRepeat } from "../repeat";
import { tellAboutTask } from "../tellApps";
import { localParts, zonedTime } from "../time";
import { settleQuestions, askAboutNumber, confirmTask, mayCheckResult, resultCheckers, syncTaskResult, takeBackBeforeDelete, tellTakenBack } from "../goalNumbers";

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
  if (!task) throw new TRPCError({ code: "NOT_FOUND", message: "That task was deleted, or you can no longer see it." });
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
  if (!allowed.some((g) => g.id === wigId)) throw new TRPCError({ code: "BAD_REQUEST", message: "This person's task can't count toward that goal. Pick one of their own team's goals." });
}

async function assertLinkable(db: PrismaClient, actor: Actor, assigneeId: string, leadMeasureId: string | null | undefined) {
  if (!leadMeasureId) return;
  const allowed = await linkableLeadMeasures(db, actor, assigneeId);
  if (!allowed.some((lm) => lm.id === leadMeasureId)) {
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: "This person's task can't count toward that weekly target. Pick one of their own team's.",
    });
  }
}

/**
 * A parent task follows its sub-tasks: done when all are done, reopened otherwise.
 * Not when it stands for a result: every step can be done without the client
 * signing, so the person is asked how it went instead.
 */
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
  if (parent.wigId) {
    if (allDone && parent.status !== "DONE") {
      await notify(db, {
        userIds: [parent.assigneeId],
        type: "TASK_DONE",
        payload: { title: `Every part of “${parent.title}” is done. Did you get it?`, body: "Open it and say how it went, or add the next part.", link: taskLink(parent.id) },
      });
    }
    return;
  }

  if (allDone && parent.status !== "DONE") {
    await db.task.update({ where: { id: parent.id }, data: { status: "DONE", completedAt: new Date() } });
    await syncTaskResult(db, parent.id);
    await notify(db, {
      userIds: [parent.createdById, parent.assigneeId],
      type: "TASK_DONE",
      payload: { title: `Done: ${parent.title}`, body: "All sub-tasks are complete.", link: taskLink(parent.id) },
    });
    await tellAboutTask(db, parent.orgId, "task.done", parent.id);
    await syncRepeat(db, parent.id);
  } else if (!allDone && parent.status === "DONE") {
    await db.task.update({ where: { id: parent.id }, data: { status: "IN_PROGRESS", completedAt: null } });
    await syncTaskResult(db, parent.id);
    await syncRepeat(db, parent.id);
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

/** Tasks made offline need an id before the server has seen them, so the steps after can refer to it. */
const deviceTaskId = z.string().regex(/^d[0-9a-f]{32}$/).optional();

const taskInput = {
  title: z.string().trim().min(1, "Give the task a title.").max(200),
  description: z.string().trim().max(5000).optional().nullable(),
  deadline: z.coerce.date().optional().nullable(),
  leadMeasureId: z.string().optional().nullable(),
  wigId: z.string().optional().nullable(),
  countValue: z.number().positive().max(100000).optional(),
  repeat: z.enum(["WORKDAY", "WEEK", "MONTH"]).optional().nullable(),
};

/** Why a task can't repeat. A result for a goal happens once, and a smaller task comes back with its big one. */
function assertCanRepeat(t: { repeat: unknown; deadline: unknown; wigId: unknown; parentTaskId: unknown }) {
  if (!t.repeat) return;
  const why = t.parentTaskId ? "A smaller task comes back with its big task. Make the big one repeat." : t.wigId ? "A result for a goal happens once, so it can't repeat." : !t.deadline ? "Pick a date first, so 4DX knows when it's due next." : null;
  if (why) throw new TRPCError({ code: "BAD_REQUEST", message: why });
}

export const tasksRouter = router({
  /** How many of the tasks behind "My team" / "Everyone" are late or stuck, other than your own. */
  othersInTrouble: actorProcedure.query(async ({ ctx }) => {
    const { actor, db } = ctx;
    if (!isOrgLeader(actor) && actor.managedTeamIds.length === 0) return { count: 0 };
    const now = localParts(new Date(), actor.timeZone);
    const today = zonedTime(now.year, now.month, now.day, 0, 0, actor.timeZone);
    const count = await db.task.count({
      where: {
        AND: [
          visibleTaskWhere(actor),
          { assigneeId: { not: actor.userId }, status: { in: OPEN }, OR: [{ status: "BLOCKED" }, { deadline: { lt: today } }] },
          isOrgLeader(actor) ? {} : { assignee: { teamMemberships: { some: { teamId: { in: actor.managedTeamIds } } } } },
        ],
      },
    });
    return { count };
  }),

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
    if (!task) throw new TRPCError({ code: "NOT_FOUND", message: "This task was deleted, or you can no longer see it." });

    const canApprove = await canApproveTask(ctx.db, actor, task);
    const wig = task.wigId ? await ctx.db.wIG.findUnique({ where: { id: task.wigId }, select: { teamId: true } }) : null;
    // A result can be declared once its parts are done; other parents finish by themselves.
    const holdsItOpen = wig ? task.subTasks.some((s) => !["DONE", "DECLINED"].includes(s.status)) : task.subTasks.length > 0;
    return {
      ...task,
      permissions: { ...permissionsFor(actor, task, canApprove, holdsItOpen), canCheckResult: Boolean(wig && task.outcome === "CLAIMED" && mayCheckResult(actor, wig)) },
    };
  }),

  /** Finds tasks by any words in the title, instructions, comments, or the name of whoever does it. */
  search: actorProcedure.input(z.object({ q: z.string().trim().min(2).max(100) })).query(async ({ ctx, input }) => {
    const words = input.q.split(/\s+/).slice(0, 6);
    const has = (w: string) => ({ contains: w.replace(/[\\%_]/g, "\\$&"), mode: "insensitive" as const });
    const tasks = await ctx.db.task.findMany({
      where: {
        AND: [
          visibleTaskWhere(ctx.actor),
          ...words.map((w) => ({ OR: [{ title: has(w) }, { description: has(w) }, { assignee: { name: has(w) } }, { comments: { some: { body: has(w) } } }] })),
        ],
      },
      include: taskListInclude,
      orderBy: { updatedAt: "desc" },
      take: 60,
    });
    // Unfinished work first, and a match in the title before a match anywhere else.
    const inTitle = (title: string) => words.every((w) => title.toLowerCase().includes(w.toLowerCase()));
    const rank = (x: (typeof tasks)[number]) => (OPEN.includes(x.status) || x.status === "AWAITING_APPROVAL" ? 0 : 2) + (inTitle(x.title) ? 0 : 1);
    return tasks.sort((a, b) => rank(a) - rank(b)).slice(0, 20);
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
        id: deviceTaskId,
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
        throw new TRPCError({ code: "FORBIDDEN", message: "You can't give this person a task. Pick someone else, or ask their Team Lead." });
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
      assertCanRepeat({ repeat: input.repeat, deadline: input.deadline, wigId: input.wigId, parentTaskId: input.parentTaskId });

      const status: TaskStatus = mode === "APPROVAL" ? "AWAITING_APPROVAL" : "TODO";
      const task = await db.task.create({
        data: {
          id: input.id,
          orgId: actor.orgId,
          title: input.title,
          description: input.description || null,
          deadline: input.deadline ?? null,
          leadMeasureId: input.wigId ? null : input.leadMeasureId || null,
          wigId: input.wigId || null,
          countValue: input.countValue ?? 1,
          repeat: input.repeat ?? null,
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
            link: taskLink(task.id),
          },
        });
      }
      await tellAboutTask(db, actor.orgId, "task.created", task.id);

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
        repeat: taskInput.repeat,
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
      // Changing what a counted result is worth means it has to be looked at again.
      const goalId = input.leadMeasureId ? null : input.wigId === undefined ? task.wigId : input.wigId || null;
      assertCanRepeat({ repeat: input.repeat === undefined ? task.repeat : input.repeat, deadline: input.deadline === undefined ? task.deadline : input.deadline, wigId: goalId, parentTaskId: task.parentTaskId });
      const goal = goalId ? await ctx.db.wIG.findUnique({ where: { id: goalId } }) : null;
      const changed = goalId !== task.wigId || (input.countValue !== undefined && input.countValue !== task.countValue);
      const recheck = Boolean(goal) && task.status === "DONE" && task.outcome !== "LOST" && changed;
      const trusted = Boolean(goal && mayCheckResult(ctx.actor, goal));
      const updated = await ctx.db.task.update({
        where: { id: task.id },
        data: {
          outcome: !goal ? null : recheck ? (trusted ? "CONFIRMED" : "CLAIMED") : undefined,
          outcomeCheckedBy: !goal ? null : recheck ? (trusted ? ctx.actor.name : null) : undefined,
          title: input.title,
          description: input.description === undefined ? undefined : input.description || null,
          deadline: input.deadline,
          leadMeasureId: input.wigId ? null : input.leadMeasureId === undefined ? undefined : input.leadMeasureId || null,
          wigId: input.leadMeasureId ? null : input.wigId === undefined ? undefined : input.wigId || null,
          countValue: input.countValue,
          repeat: input.repeat,
        },
      });
      await syncTaskResult(ctx.db, task.id, ctx.actor);
      if (recheck) await askAfter(ctx.db, ctx.actor, updated.outcome, goal!);
      return updated;
    }),

  setStatus: actorProcedure
    .input(
      z.object({
        id: z.string(),
        status: z.enum(["TODO", "IN_PROGRESS", "BLOCKED", "DONE"]),
        help: z.object({ helperId: z.string(), message: z.string().trim().min(1).max(2000) }).optional(),
        /** For a task that stands for a result: did it happen, how much, and what shows it. */
        result: z.object({ won: z.boolean(), amount: z.number().positive().max(100000).optional(), note: z.string().trim().max(1000).optional() }).optional(),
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
      const wig = task.wigId ? await db.wIG.findUnique({ where: { id: task.wigId } }) : null;
      const lost = Boolean(wig && input.result && !input.result.won);
      if (input.status === "DONE" && !lost) {
        const pending = await db.task.count({
          where: { parentTaskId: task.id, status: { notIn: ["DONE", "DECLINED"] } },
        });
        if (pending > 0) {
          throw new TRPCError({
            code: "BAD_REQUEST",
            message: wig ? "Finish its parts first, or say it didn't happen." : "This task finishes automatically when all its sub-tasks are done.",
          });
        }
      }

      const updated = await db.task.update({
        where: { id: task.id },
        data: {
          status: input.status,
          completedAt: input.status === "DONE" ? (task.completedAt ?? new Date()) : null,
          ...(input.status !== "DONE"
            ? { outcome: null, resultNote: null, outcomeCheckedBy: null }
            : wig && task.status !== "DONE"
              ? {
                  outcome: lost ? "LOST" : mayCheckResult(actor, wig) ? "CONFIRMED" : "CLAIMED",
                  outcomeCheckedBy: !lost && mayCheckResult(actor, wig) ? actor.name : null,
                  resultNote: input.result?.note || null,
                  countValue: input.result?.won ? input.result.amount : undefined,
                }
              : {}),
        },
        include: taskListInclude,
      });

      await markSeen(db, actor.userId, taskLink(task.id));
      if (input.status !== "BLOCKED" && task.status === "BLOCKED") {
        await settleNotifications(db, { type: "HELP_REQUESTED", orgId: actor.orgId, link: taskLink(task.id), title: `No longer stuck: ${task.title}`, body: `${actor.name} is moving again.` });
        await db.helpRequest.updateMany({
          where: { taskId: task.id, status: "OPEN" },
          data: { status: "RESOLVED", resolvedAt: new Date() },
        });
      }
      if (input.status === "BLOCKED" && input.help) {
        await createHelpRequest(db, actor, task, input.help.helperId, input.help.message);
      }
      if (input.status === "DONE" && task.createdById !== actor.userId && updated.outcome !== "CLAIMED") {
        await notify(db, {
          userIds: [task.createdById],
          type: "TASK_DONE",
          payload: { title: lost ? `Didn't happen: ${task.title}` : `${actor.name} finished: ${task.title}`, body: lost ? (input.result?.note ?? undefined) : undefined, link: taskLink(task.id) },
        });
      }
      if (input.status === "DONE" || task.status === "DONE") {
        await syncTaskResult(db, task.id, actor);
        await syncParent(db, task.parentTaskId);
        await syncRepeat(db, task.id);
      }
      if (wig && task.status !== "DONE") await askAfter(db, actor, updated.outcome, wig);
      if (input.status !== "DONE") {
        await tellTakenBack(db, actor, task);
        if (task.status === "DONE") await settleQuestions(db, actor, task.wigId, false);
      }
      if (input.status !== task.status && (input.status === "DONE" || input.status === "BLOCKED")) {
        await tellAboutTask(db, actor.orgId, input.status === "DONE" ? "task.done" : "task.stuck", task.id);
      }

      return updated;
    }),

  /** "Yes, it happened", said on the task itself instead of on the goal. */
  confirmResult: actorProcedure.input(z.object({ id: z.string() })).mutation(async ({ ctx, input }) => {
    const { actor, db } = ctx;
    const task = await db.task.findFirst({ where: { id: input.id, orgId: actor.orgId }, include: { wig: true } });
    if (!task?.wig) throw new TRPCError({ code: "NOT_FOUND", message: "Task not found." });
    if (!mayCheckResult(actor, task.wig)) throw new TRPCError({ code: "FORBIDDEN", message: "Only whoever runs this goal can check its results." });
    if (!(await confirmTask(db, task.id, actor))) throw new TRPCError({ code: "BAD_REQUEST", message: "Someone has already dealt with this." });
    await notify(db, { userIds: [task.assigneeId], type: "TASK_APPROVED", excludeUserId: actor.userId, payload: { title: `Confirmed: ${task.title}`, body: `It counts toward “${task.wig.title}”.`, link: taskLink(task.id) } });
    await settleQuestions(db, actor, task.wig.id);
    await askAfter(db, actor, "CONFIRMED", task.wig);
    return { ok: true };
  }),

  /** "That didn't happen": whoever is asked about the number takes one result off it and sends the task back. */
  sendBack: actorProcedure
    .input(z.object({ id: z.string(), note: z.string().trim().max(1000).optional() }))
    .mutation(async ({ ctx, input }) => {
      const { actor, db } = ctx;
      const task = await db.task.findFirst({ where: { id: input.id, orgId: actor.orgId }, include: { wig: true, goalEntries: { where: { needsCheck: true } } } });
      if (!task?.wig) throw new TRPCError({ code: "NOT_FOUND", message: "Task not found." });
      if (!mayCheckResult(actor, task.wig)) throw new TRPCError({ code: "FORBIDDEN", message: "Only whoever runs this goal can check its results." });
      // Once the lead has confirmed it, only the MD or Assistant can still send it back, while their own yes is pending.
      const open = task.outcome === "CLAIMED" || (task.outcome === "CONFIRMED" && isOrgLeader(actor) && task.goalEntries.length > 0);
      const { count } = open
        ? await db.task.updateMany({ where: { id: task.id, status: "DONE", outcome: task.outcome }, data: { outcome: null, outcomeCheckedBy: null, resultNote: null, status: "IN_PROGRESS", completedAt: null } })
        : { count: 0 };
      if (count === 0) throw new TRPCError({ code: "BAD_REQUEST", message: "Someone has already dealt with this." });
      await syncTaskResult(db, task.id, actor);
      await syncParent(db, task.parentTaskId);
      await settleQuestions(db, actor, task.wig.id);
      if (input.note) await db.taskComment.create({ data: { taskId: task.id, authorId: actor.userId, body: input.note } });
      const lead = task.outcome === "CONFIRMED" ? await resultCheckers(db, task.wig) : [];
      await notify(db, {
        userIds: [...new Set([task.assigneeId, ...lead])],
        type: "TASK_COMMENT",
        excludeUserId: actor.userId,
        payload: { title: `${actor.name} says it's not there yet: ${task.title}`, body: input.note ?? `It no longer counts toward “${task.wig.title}”.`, link: taskLink(task.id) },
      });
      return { ok: true };
    }),

  delete: actorProcedure.input(z.object({ id: z.string() })).mutation(async ({ ctx, input }) => {
    const task = await findVisibleTask(ctx.db, ctx.actor, input.id);
    if (task.createdById !== ctx.actor.userId) {
      throw new TRPCError({ code: "FORBIDDEN", message: "Only the person who created this task can delete it." });
    }
    await keepForUndo(ctx.db, ctx.actor, task.id);
    await takeBackBeforeDelete(ctx.db, task.id);
    await ctx.db.task.delete({ where: { id: task.id } });
    await tellTakenBack(ctx.db, ctx.actor, task);
    await settleQuestions(ctx.db, ctx.actor, task.wigId, false);
    await syncParent(ctx.db, task.parentTaskId);
    return { ok: true };
  }),

  /** "Undo" after deleting: everything comes back, comments and smaller tasks included. */
  undelete: actorProcedure.input(z.object({ id: z.string() })).mutation(async ({ ctx, input }) => {
    const back = await putBack(ctx.db, ctx.actor, input.id);
    for (const task of back) await syncTaskResult(ctx.db, task.id, ctx.actor);
    await syncParent(ctx.db, back[0].parentTaskId);
    for (const task of back) {
      const wig = task.wigId ? await ctx.db.wIG.findUnique({ where: { id: task.wigId } }) : null;
      if (wig) await askAfter(ctx.db, ctx.actor, task.outcome, wig);
    }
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
    await settleNotifications(db, { type: "TASK_APPROVAL_NEEDED", orgId: actor.orgId, link: taskLink(task.id), title: `${actor.name} approved: ${task.title}`, body: "Nothing left to do here." });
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
      await settleNotifications(db, { type: "TASK_APPROVAL_NEEDED", orgId: actor.orgId, link: taskLink(task.id), title: `${actor.name} declined: ${task.title}`, body: input.reason });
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
        await db.task.update({ where: { id: task.id }, data: { status: "BLOCKED", completedAt: null, outcome: null, resultNote: null, outcomeCheckedBy: null } });
        await syncTaskResult(db, task.id, actor);
        await tellTakenBack(db, actor, task);
        await settleQuestions(db, actor, task.wigId, false);
        if (task.status === "DONE") {
          await syncParent(db, task.parentTaskId);
          await syncRepeat(db, task.id);
        }
        await tellAboutTask(db, actor.orgId, "task.stuck", task.id);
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
    // Sorted means sorted: with nobody left to wait for, the task isn't stuck any more.
    const waiting = await db.helpRequest.count({ where: { taskId: request.task.id, status: "OPEN" } });
    const { count: freed } = waiting > 0 ? { count: 0 } : await db.task.updateMany({ where: { id: request.task.id, status: "BLOCKED" }, data: { status: "IN_PROGRESS" } });
    await markSeen(db, actor.userId, taskLink(request.task.id));
    await notify(db, {
      userIds: [request.requesterId, request.helperId],
      type: "HELP_RESOLVED",
      excludeUserId: actor.userId,
      payload: {
        title: `${actor.name} marked the help request as sorted: ${request.task.title}`,
        body: actor.userId === request.helperId ? (freed ? "You can go on now. Still can't? Press “I'm stuck” again." : "You're still waiting for someone else on this one.") : undefined,
        link: taskLink(request.task.id),
      },
    });
    return { ok: true };
  }),

  /** "+ Log" on a lead measure: a completed, linked task for work done without one. */
  quickLog: actorProcedure
    .input(
      z.object({
        id: deviceTaskId,
        leadMeasureId: z.string().optional(),
        wigId: z.string().optional(),
        amount: z.number().positive().max(100000),
        note: z.string().trim().max(500).optional(),
        /** Another app writing down what someone did, like the CRM when a rep closes a deal. */
        personId: z.string().optional(),
        doneAt: z.date().optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const { actor, db } = ctx;
      if (Boolean(input.leadMeasureId) === Boolean(input.wigId)) throw new TRPCError({ code: "BAD_REQUEST", message: "Pick one thing for it to count toward." });
      const assigneeId = input.personId ?? actor.userId;
      const forOther = assigneeId !== actor.userId;
      if (forOther) {
        const target = await loadProfile(db, actor.orgId, assigneeId);
        if (!target) throw new TRPCError({ code: "NOT_FOUND", message: "That person isn't in your organization." });
        if (assignMode(actor, target) !== "DIRECT") throw new TRPCError({ code: "FORBIDDEN", message: "You can only write down work for people you can give tasks to." });
      }
      await assertLinkable(db, actor, assigneeId, input.leadMeasureId);
      await assertGoalLinkable(db, actor, assigneeId, input.wigId);
      const lm = input.leadMeasureId
        ? await db.leadMeasure.findUniqueOrThrow({ where: { id: input.leadMeasureId }, select: { unit: true } })
        : await db.wIG.findUniqueOrThrow({ where: { id: input.wigId! }, select: { unit: true } });
      const now = new Date();
      if (input.doneAt && (input.doneAt > now || now.getTime() - input.doneAt.getTime() > 62 * 86400000)) throw new TRPCError({ code: "BAD_REQUEST", message: "The day must be in the last two months, and not later than today." });
      const wig = input.wigId ? await db.wIG.findUniqueOrThrow({ where: { id: input.wigId } }) : null;
      // Said about someone else by an app, so a person still has to say it's right.
      const trusted = Boolean(wig && !forOther && mayCheckResult(actor, wig));
      const task = await db.task.create({
        data: {
          id: input.id,
          orgId: actor.orgId,
          title: input.note || `Added ${input.amount} ${input.amount === 1 ? lm.unit.replace(/([^s])s$/, "$1") : lm.unit}`,
          leadMeasureId: input.leadMeasureId ?? null,
          wigId: input.wigId ?? null,
          countValue: input.amount,
          assigneeId,
          createdById: actor.userId,
          status: "DONE",
          completedAt: input.doneAt ?? now,
          outcome: wig ? (trusted ? "CONFIRMED" : "CLAIMED") : null,
          outcomeCheckedBy: trusted ? actor.name : null,
        },
      });
      await syncTaskResult(db, task.id, forOther ? undefined : actor);
      if (wig) await askAfter(db, actor, task.outcome, wig);
      await tellAboutTask(db, actor.orgId, "task.done", task.id);
      return task;
    }),
});

/** Somebody still has to confirm it here, or it's confirmed here and the company goal above is next. */
async function askAfter(db: PrismaClient, actor: Actor, outcome: string | null, wig: { id: string; parentWigId: string | null }) {
  if (outcome === "CLAIMED") await askAboutNumber(db, actor, wig.id);
  else if (outcome === "CONFIRMED" && wig.parentWigId && !isOrgLeader(actor)) await askAboutNumber(db, actor, wig.parentWigId);
}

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
