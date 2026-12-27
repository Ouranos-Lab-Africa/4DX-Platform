import { TRPCError } from "@trpc/server";
import type { Prisma, PrismaClient } from "@/generated/prisma/client";

const KEEP_DAYS = 30;
const parts = { comments: true, helpRequests: true } satisfies Prisma.TaskInclude;
type Whole = Prisma.TaskGetPayload<{ include: typeof parts }>;

/** Remembers a task, its smaller tasks and what was said on them, just before they're deleted. */
export async function keepForUndo(db: PrismaClient, actor: { userId: string; orgId: string }, taskId: string) {
  const tasks = await db.task.findMany({ where: { OR: [{ id: taskId }, { parentTaskId: taskId }] }, include: parts });
  tasks.sort((a, b) => Number(b.id === taskId) - Number(a.id === taskId));
  const snapshot = JSON.parse(JSON.stringify(tasks)) as Prisma.InputJsonValue;
  const data = { orgId: actor.orgId, deletedById: actor.userId, deletedAt: new Date(), snapshot };
  await db.deletedTask.upsert({ where: { id: taskId }, create: { id: taskId, ...data }, update: data });
  await db.deletedTask.deleteMany({ where: { deletedAt: { lt: new Date(Date.now() - KEEP_DAYS * 86400000) } } });
}

/** Puts a deleted task back as it was. Returns it first, then its smaller tasks. */
export async function putBack(db: PrismaClient, actor: { userId: string; orgId: string }, taskId: string) {
  return db.$transaction(async (tx) => {
    const kept = await tx.deletedTask.findUnique({ where: { id: taskId } });
    if (!kept || kept.orgId !== actor.orgId || kept.deletedById !== actor.userId) throw new TRPCError({ code: "NOT_FOUND", message: "It's too late to bring that task back." });
    // Taken first, so pressing Undo twice can't bring it back twice.
    await tx.deletedTask.delete({ where: { id: taskId } });
    const tasks = kept.snapshot as unknown as Whole[];
    // What it hung on may have gone since.
    const parentId = tasks[0].parentTaskId;
    const parent = parentId ? await tx.task.findUnique({ where: { id: parentId }, select: { id: true } }) : null;
    if (parentId && !parent) tasks[0].parentTaskId = null;
    const wigs = new Set((await tx.wIG.findMany({ where: { id: { in: tasks.flatMap((t) => t.wigId ?? []) } }, select: { id: true } })).map((w) => w.id));
    const targets = new Set((await tx.leadMeasure.findMany({ where: { id: { in: tasks.flatMap((t) => t.leadMeasureId ?? []) } }, select: { id: true } })).map((l) => l.id));
    // Something else may follow the finished task by now.
    if (tasks[0].repeatOf && (await tx.task.count({ where: { repeatOf: tasks[0].repeatOf } })) > 0) tasks[0].repeatOf = null;
    for (const { comments, helpRequests, ...t } of tasks) {
      await tx.task.create({ data: { ...t, wigId: t.wigId && wigs.has(t.wigId) ? t.wigId : null, leadMeasureId: t.leadMeasureId && targets.has(t.leadMeasureId) ? t.leadMeasureId : null } });
      if (comments.length) await tx.taskComment.createMany({ data: comments });
      if (helpRequests.length) await tx.helpRequest.createMany({ data: helpRequests });
    }
    return tasks;
  });
}
