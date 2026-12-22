/**
 * How a goal's number moves. Each change is a GoalEntry, so the number can be
 * explained ("what moved this?") and undone when a task is reopened, edited or
 * deleted. A team goal passes its changes up to the company goal it supports
 * when that goal adds up team goals and both count the same unit.
 */
import type { GoalSource, Prisma, PrismaClient, TeamRole } from "@/generated/prisma/client";

type Tx = Prisma.TransactionClient;
type GoalLike = { id: string; fromValue: number; toValue: number };

export const sameUnit = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

export function passesUp(child: { addsToParent: boolean; unit: string }, parent: { source: GoalSource; status: string; unit: string } | null | undefined) {
  return Boolean(parent && child.addsToParent && parent.source === "TEAM_GOALS" && parent.status === "ACTIVE" && sameUnit(child.unit, parent.unit));
}

/** A result always moves the goal toward its target, so on "30 complaints to 5" it counts down. */
export const towardTarget = (goal: GoalLike, amount: number) => (goal.toValue < goal.fromValue ? -amount : amount);

async function addEntry(tx: Tx, wigId: string, delta: number, by: { taskId?: string; userId?: string; viaWigId?: string }) {
  await tx.goalEntry.create({ data: { wigId, delta, taskId: by.taskId, userId: by.userId, viaWigId: by.viaWigId } });
  await tx.wIG.update({ where: { id: wigId }, data: { currentValue: { increment: delta }, valueUpdatedAt: new Date() } });
}

async function move(tx: Tx, wigId: string, delta: number, by: { taskId?: string; userId?: string }) {
  const wig = await tx.wIG.findUniqueOrThrow({ where: { id: wigId }, include: { parentWig: true } });
  await addEntry(tx, wig.id, delta, by);
  if (passesUp(wig, wig.parentWig)) await addEntry(tx, wig.parentWig!.id, delta, { ...by, viaWigId: wig.id });
}

/** Someone types the number, or confirms it by saving the same one. */
export async function setGoalValue(db: PrismaClient, wigId: string, value: number, userId: string) {
  await db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "WIG" WHERE id = ${wigId} FOR UPDATE`;
    const wig = await tx.wIG.findUniqueOrThrow({ where: { id: wigId } });
    const delta = value - wig.currentValue;
    if (delta === 0) await tx.wIG.update({ where: { id: wigId }, data: { valueUpdatedAt: new Date() } });
    else await move(tx, wigId, delta, { userId });
  });
}

async function takeBack(tx: Tx, taskId: string) {
  const entries = await tx.goalEntry.findMany({ where: { taskId }, include: { wig: { select: { status: true } } } });
  for (const e of entries) {
    // A closed goal keeps the number it was closed with.
    if (e.wig.status !== "ACTIVE") continue;
    await tx.goalEntry.delete({ where: { id: e.id } });
    await tx.wIG.update({ where: { id: e.wigId }, data: { currentValue: { decrement: e.delta }, valueUpdatedAt: new Date() } });
  }
}

/** Make the goal agree with a task after its status, link or amount changed. Safe to call twice. */
export async function syncTaskResult(db: PrismaClient, taskId: string) {
  await db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "Task" WHERE id = ${taskId} FOR UPDATE`;
    const task = await tx.task.findUnique({ where: { id: taskId }, include: { wig: true, goalEntries: true } });
    if (!task) return;
    const own = task.goalEntries.find((e) => !e.viaWigId);
    const counts = task.status === "DONE" && task.wig;
    const delta = counts ? towardTarget(task.wig!, task.countValue) : 0;
    if (own && counts && own.wigId === task.wigId && own.delta === delta) return;
    if (own) await takeBack(tx, taskId);
    if (counts && task.wig!.status === "ACTIVE" && task.wig!.source === "TASKS") await move(tx, task.wig!.id, delta, { taskId, userId: task.assigneeId });
  });
}

/** Before a task is deleted: its sub-tasks go with it, so their results go too. */
export async function takeBackBeforeDelete(db: PrismaClient, taskId: string) {
  await db.$transaction(async (tx) => {
    const ids = await tx.task.findMany({ where: { OR: [{ id: taskId }, { parentTaskId: taskId }] }, select: { id: true } });
    for (const { id } of ids) await takeBack(tx, id);
  });
}

// ─── Who is asked each week ─────────────────────────────────────────────────

type Named = { id: string; name: string };

/** The chosen person while they're still around, otherwise whoever runs the team. */
export function teamConfirmer(confirmerId: string | null, members: { role: TeamRole; user: Named }[]): Named | null {
  const pick = members.find((m) => m.user.id === confirmerId) ?? members.find((m) => m.role === "LEAD") ?? members.find((m) => m.role === "DEPUTY");
  return pick ? { id: pick.user.id, name: pick.user.name } : null;
}

/** Company goals can be confirmed by the MD, the Assistant or a Team Lead. */
export async function companyConfirmers(db: PrismaClient, orgId: string) {
  const [leaders, leads] = await Promise.all([
    db.orgMembership.findMany({ where: { orgId, role: { in: ["MD", "MD_ASSISTANT"] } }, select: { role: true, user: { select: { id: true, name: true } } } }),
    db.teamMembership.findMany({ where: { role: "LEAD", team: { orgId, archivedAt: null } }, select: { user: { select: { id: true, name: true } } } }),
  ]);
  const usual = leaders.find((l) => l.role === "MD_ASSISTANT") ?? leaders.find((l) => l.role === "MD");
  const all = new Map([...leaders, ...leads].map((p) => [p.user.id, p.user]));
  return { people: [...all.values()], resolve: (confirmerId: string | null): Named | null => (confirmerId && all.get(confirmerId)) || usual?.user || null };
}

/** Goals this person should confirm: theirs, and not looked at since the week began. */
export async function goalsWaitingFor(db: PrismaClient, orgId: string, userId: string, weekStart: Date) {
  const wigs = await db.wIG.findMany({
    where: { orgId, status: "ACTIVE", source: "CONFIRM", valueUpdatedAt: { lt: weekStart }, OR: [{ teamId: null }, { team: { archivedAt: null } }] },
    orderBy: { createdAt: "asc" },
    include: { team: { select: { name: true, members: { select: { role: true, user: { select: { id: true, name: true } } } } } } },
  });
  if (wigs.length === 0) return [];
  const company = await companyConfirmers(db, orgId);
  return wigs
    .filter((w) => (w.team ? teamConfirmer(w.confirmerId, w.team.members) : company.resolve(w.confirmerId))?.id === userId)
    .map((w) => ({
      id: w.id,
      title: w.title,
      description: w.description,
      unit: w.unit,
      fromValue: w.fromValue,
      toValue: w.toValue,
      currentValue: w.currentValue,
      deadline: w.deadline,
      teamName: w.team?.name ?? null,
      valueUpdatedAt: w.valueUpdatedAt,
    }));
}
