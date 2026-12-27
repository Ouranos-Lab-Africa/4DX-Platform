import { Prisma, type PrismaClient, type TaskRepeat } from "@/generated/prisma/client";
import { tellAboutTask } from "./tellApps";
import { localParts, safeTimeZone, zonedTime } from "./time";

/** The next day a repeating task is due: later than the last one, and never already gone. */
export function nextDeadline(last: Date, repeat: TaskRepeat, timeZone: string, now = new Date()): Date {
  const p = localParts(last, timeZone);
  const on = (month: number, day: number) => zonedTime(p.year, month, day, p.hour, p.minute, timeZone);
  const daysIn = (month: number) => new Date(Date.UTC(p.year, month + 1, 0)).getUTCDate();
  const lastOfMonth = p.day === daysIn(p.month);
  for (let i = 1; ; i++) {
    let next: Date;
    if (repeat === "MONTH") next = on(p.month + i, lastOfMonth ? daysIn(p.month + i) : Math.min(p.day, daysIn(p.month + i)));
    else {
      next = on(p.month, p.day + i * (repeat === "WEEK" ? 7 : 1));
      if (repeat === "WORKDAY" && [0, 6].includes(localParts(next, timeZone).weekday)) continue;
    }
    if (next > now) return next;
  }
}

/**
 * Call after a task is finished or opened again. Finishing a repeating task puts the next one
 * on the list, once. Opening it again takes that one back, unless someone has started on it.
 */
export async function syncRepeat(db: PrismaClient, taskId: string) {
  const task = await db.task.findUnique({
    where: { id: taskId },
    include: { org: { select: { timezone: true } }, subTasks: { include: { assignee: { select: { deactivatedAt: true } } } }, leadMeasure: { select: { archivedAt: true, wig: { select: { status: true } } } } },
  });
  if (!task?.repeat || !task.deadline) return;

  if (task.status !== "DONE") {
    const next = await db.task.findUnique({ where: { repeatOf: task.id }, include: { subTasks: { select: { status: true } }, _count: { select: { comments: true } } } });
    const untouched = next && next.status === "TODO" && next._count.comments === 0 && next.subTasks.every((s) => s.status === "TODO") && next.updatedAt.getTime() - next.createdAt.getTime() < 2000;
    if (untouched) await db.task.deleteMany({ where: { id: next.id, status: "TODO" } });
    return;
  }

  const deadline = nextDeadline(task.deadline, task.repeat, safeTimeZone(task.org.timezone));
  const moved = deadline.getTime() - task.deadline.getTime();
  // A weekly target that has since closed can't be counted toward any more.
  const target = task.leadMeasure && !task.leadMeasure.archivedAt && task.leadMeasure.wig.status === "ACTIVE" ? task.leadMeasureId : null;
  const { orgId, title, description, countValue, assigneeId, createdById, approvedById, approvedAt, repeat } = task;
  try {
    const next = await db.task.create({
      data: {
        orgId, title, description, countValue, assigneeId, createdById, approvedById, approvedAt, repeat, deadline,
        leadMeasureId: target,
        repeatOf: task.id,
        subTasks: {
          create: task.subTasks
            .filter((s) => s.status !== "DECLINED" && !s.assignee.deactivatedAt)
            .map((s) => ({ orgId, title: s.title, description: s.description, countValue: s.countValue, assigneeId: s.assigneeId, createdById: s.createdById, approvedById: s.approvedById, approvedAt: s.approvedAt, leadMeasureId: s.leadMeasureId === task.leadMeasureId ? target : s.leadMeasureId, deadline: s.deadline && new Date(s.deadline.getTime() + moved) })),
        },
      },
    });
    await tellAboutTask(db, orgId, "task.created", next.id);
  } catch (error) {
    // Finished twice at the same moment: the first one already made it.
    if (!(error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002")) throw error;
  }
}
