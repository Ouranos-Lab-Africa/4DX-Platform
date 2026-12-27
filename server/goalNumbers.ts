/**
 * How a goal's number moves. Each change is a GoalEntry, so the number can be
 * explained ("what moved this?") and undone when a task is reopened, edited or
 * deleted. A team goal passes its changes up to the company goal it supports
 * when that goal adds up team goals and both count the same unit.
 *
 * The number moves straight away, but the system only knows that somebody said so.
 * Each change therefore waits for a person to say it's right: first whoever runs
 * the team goal, then the MD or Assistant for the company goal it adds to.
 */
import { notify, settleNotifications } from "./notify";
import { tellAboutGoal } from "./tellApps";
import type { GoalSource, Prisma, PrismaClient, TeamRole } from "@/generated/prisma/client";

type Tx = Prisma.TransactionClient;
type By = { taskId?: string; userId?: string; viaWigId?: string };
/** Whether the change still has to be confirmed on the goal itself, and on the company goal above it. */
type Checks = { here: boolean; above: boolean; name?: string | null };
type GoalLike = { id: string; fromValue: number; toValue: number };

export const sameUnit = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

export function passesUp(child: { addsToParent: boolean; unit: string }, parent: { source: GoalSource; status: string; unit: string } | null | undefined) {
  return Boolean(parent && child.addsToParent && parent.source === "TEAM_GOALS" && parent.status === "ACTIVE" && sameUnit(child.unit, parent.unit));
}

/** A result always moves the goal toward its target, so on "30 complaints to 5" it counts down. */
export const towardTarget = (goal: GoalLike, amount: number) => (goal.toValue < goal.fromValue ? -amount : amount);

async function addEntry(tx: Tx, wigId: string, delta: number, by: By, needsCheck: boolean, checkedBy?: string | null) {
  await tx.goalEntry.create({ data: { wigId, delta, ...by, needsCheck, checkedBy: needsCheck ? null : checkedBy } });
  await tx.wIG.update({ where: { id: wigId }, data: { currentValue: { increment: delta }, valueUpdatedAt: new Date() } });
  await tellAboutGoal(tx, "goal.moved", wigId, delta);
}

async function move(tx: Tx, wigId: string, delta: number, by: By, checks: Checks) {
  const wig = await tx.wIG.findUniqueOrThrow({ where: { id: wigId }, include: { parentWig: true } });
  await addEntry(tx, wig.id, delta, by, checks.here, checks.name);
  if (passesUp(wig, wig.parentWig)) await addEntry(tx, wig.parentWig!.id, delta, { ...by, viaWigId: wig.id }, checks.above, checks.name);
}

type Person = { userId: string; name: string; orgRole: string };
const leads = (actor: { orgRole: string }) => actor.orgRole === "MD" || actor.orgRole === "MD_ASSISTANT";

/** Someone types the number, or confirms it by saving the same one. Either way they vouch for all of it. */
export async function setGoalValue(db: PrismaClient, wigId: string, value: number, actor: Person) {
  await db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "WIG" WHERE id = ${wigId} FOR UPDATE`;
    const wig = await tx.wIG.findUniqueOrThrow({ where: { id: wigId } });
    const waiting = await tx.goalEntry.findMany({ where: { wigId, needsCheck: true }, select: { id: true } });
    await markChecked(tx, wigId, waiting.map((e) => e.id), actor);
    const delta = value - wig.currentValue;
    if (delta === 0) await tx.wIG.update({ where: { id: wigId }, data: { valueUpdatedAt: new Date() } });
    else await move(tx, wigId, delta, { userId: actor.userId }, { here: false, above: !leads(actor), name: actor.name });
  });
}

/** Returns the tasks whose results were settled by this. */
async function markChecked(tx: Tx, wigId: string, entryIds: string[], actor: Person) {
  const entries = await tx.goalEntry.findMany({ where: { id: { in: entryIds }, wigId, needsCheck: true }, select: { id: true, taskId: true, viaWigId: true } });
  if (entries.length === 0) return [];
  const checked = { needsCheck: false, checkedBy: actor.name };
  await tx.goalEntry.updateMany({ where: { id: { in: entries.map((e) => e.id) } }, data: checked });
  const taskIds = entries.flatMap((e) => (e.taskId && !e.viaWigId ? [e.taskId] : []));
  const claimed = await tx.task.findMany({ where: { id: { in: taskIds }, outcome: "CLAIMED" }, select: { id: true, title: true, assigneeId: true } });
  await tx.task.updateMany({ where: { id: { in: claimed.map((t) => t.id) } }, data: { outcome: "CONFIRMED", outcomeCheckedBy: actor.name } });
  // The MD doesn't need asking about something the MD has just confirmed.
  if (leads(actor)) await tx.goalEntry.updateMany({ where: { taskId: { in: taskIds }, needsCheck: true }, data: checked });
  return claimed;
}

/** "Yes, that's right" to exactly the changes that were on screen; anything newer is asked about separately. */
export async function confirmChanges(db: PrismaClient, wigId: string, entryIds: string[], actor: Person) {
  return db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "WIG" WHERE id = ${wigId} FOR UPDATE`;
    return markChecked(tx, wigId, entryIds, actor);
  });
}

/** The same yes, given on a single task. False when there was nothing left to confirm. */
export async function confirmTask(db: PrismaClient, taskId: string, actor: Person) {
  return db.$transaction(async (tx) => {
    const { count } = await tx.task.updateMany({ where: { id: taskId, status: "DONE", outcome: "CLAIMED" }, data: { outcome: "CONFIRMED", outcomeCheckedBy: actor.name } });
    if (count === 0) return false;
    await tx.goalEntry.updateMany({ where: { taskId, needsCheck: true, ...(leads(actor) ? {} : { viaWigId: null }) }, data: { needsCheck: false, checkedBy: actor.name } });
    return true;
  });
}

async function takeBack(tx: Tx, taskId: string) {
  const entries = await tx.goalEntry.findMany({ where: { taskId }, include: { wig: { select: { status: true } } } });
  for (const e of entries) {
    // A closed goal keeps the number it was closed with.
    if (e.wig.status !== "ACTIVE") continue;
    await tx.goalEntry.delete({ where: { id: e.id } });
    await tx.wIG.update({ where: { id: e.wigId }, data: { currentValue: { decrement: e.delta }, valueUpdatedAt: new Date() } });
    await tellAboutGoal(tx, "goal.moved", e.wigId, -e.delta);
  }
}

/** Make the goal agree with a task after its status, link or amount changed. Safe to call twice. */
export async function syncTaskResult(db: PrismaClient, taskId: string, actor?: Person) {
  await db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "Task" WHERE id = ${taskId} FOR UPDATE`;
    const task = await tx.task.findUnique({ where: { id: taskId }, include: { wig: true, goalEntries: true } });
    if (!task) return;
    const own = task.goalEntries.find((e) => !e.viaWigId);
    // Results counted before checking existed have no outcome, only their entry.
    const won = task.outcome === "CLAIMED" || task.outcome === "CONFIRMED" || (task.outcome === null && own);
    const counts = task.status === "DONE" && won && task.wig;
    const delta = counts ? towardTarget(task.wig!, task.countValue) : 0;
    if (own && counts && own.wigId === task.wigId && own.delta === delta) return;
    if (own) await takeBack(tx, taskId);
    if (counts && task.wig!.status === "ACTIVE" && task.wig!.source === "TASKS") {
      const byLeader = Boolean(actor && leads(actor));
      await move(tx, task.wig!.id, delta, { taskId, userId: task.assigneeId }, { here: task.outcome === "CLAIMED", above: !byLeader, name: task.outcomeCheckedBy });
    }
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

// ─── Is this number right? ──────────────────────────────────────────────────

const RUNS_TEAM = { role: { in: ["LEAD" as const, "DEPUTY" as const] } };

/** Whose numbers this person is asked about: their teams' goals; company goals, and teams nobody runs, for the MD and Assistant. */
export function goalsCheckedBy(actor: { orgId: string; orgRole: string; managedTeamIds: string[] }): Prisma.WIGWhereInput {
  return { orgId: actor.orgId, OR: [{ teamId: { in: actor.managedTeamIds } }, ...(leads(actor) ? [{ teamId: null }, { team: { archivedAt: null, members: { none: RUNS_TEAM } } }] : [])] };
}

/** Whoever runs the goal; the MD and Assistant can step in on any team's. */
export function mayCheckResult(actor: { orgRole: string; managedTeamIds: string[] }, wig: { teamId: string | null }) {
  return leads(actor) || (wig.teamId !== null && actor.managedTeamIds.includes(wig.teamId));
}

type Change = { delta: number; viaWigId: string | null; task: { outcome: string | null } | null };
/** A company goal is asked about only once the team's own lead has said yes, so the MD never vouches for a guess. */
export const readyToCheck = (e: Change) => !(e.viaWigId && e.task?.outcome === "CLAIMED");

const tidy = (n: number) => Math.round(n * 1e6) / 1e6;
/** "It went from 3 to 4": the last number somebody vouched for, and the one being asked about. */
export function fromAndTo(currentValue: number, unchecked: Change[]) {
  const total = (list: Change[]) => list.reduce((sum, e) => sum + e.delta, 0);
  const from = tidy(currentValue - total(unchecked));
  return { from, to: tidy(from + total(unchecked.filter(readyToCheck))) };
}

/** Goals whose number has moved and needs this person's yes. One question per goal, however many changes. */
export async function numbersToCheck(db: PrismaClient, actor: { orgId: string; orgRole: string; managedTeamIds: string[] }) {
  const wigs = await db.wIG.findMany({
    where: { status: "ACTIVE", ...goalsCheckedBy(actor), entries: { some: { needsCheck: true } } },
    orderBy: { createdAt: "asc" },
    select: {
      id: true, title: true, unit: true, currentValue: true, team: { select: { name: true } },
      entries: {
        where: { needsCheck: true },
        orderBy: { createdAt: "asc" },
        select: { id: true, delta: true, viaWigId: true, user: { select: { name: true } }, viaWig: { select: { team: { select: { name: true } } } }, task: { select: { title: true, resultNote: true, outcome: true } } },
      },
    },
  });
  return wigs.flatMap(({ entries, team, currentValue, ...w }) => {
    const ready = entries.filter(readyToCheck);
    if (ready.length === 0) return [];
    return [{
      ...w,
      teamName: team?.name ?? null,
      ...fromAndTo(currentValue, entries),
      changes: ready.map((e) => ({ id: e.id, delta: e.delta, who: e.user?.name ?? null, team: e.viaWig?.team?.name ?? null, title: e.task?.title ?? null, note: e.task?.resultNote ?? null })),
    }];
  });
}

/** Who gets asked to check it. */
export async function resultCheckers(db: PrismaClient, wig: { orgId: string; teamId: string | null }) {
  if (wig.teamId) {
    const run = await db.teamMembership.findMany({ where: { teamId: wig.teamId, ...RUNS_TEAM }, select: { userId: true } });
    if (run.length) return run.map((m) => m.userId);
  }
  const leaders = await db.orgMembership.findMany({ where: { orgId: wig.orgId, role: { in: ["MD", "MD_ASSISTANT"] } }, select: { userId: true } });
  return leaders.map((l) => l.userId);
}

const num = (n: number) => n.toLocaleString("en-GB", { maximumFractionDigits: 2 });

/** Opens the goal itself: what moved it, and the question if it is still waiting for an answer. */
const goalLink = (id: string) => `/dashboard?goal=${id}`;

/** The number just moved, so ask whoever has to say it's right. */
export async function askAboutNumber(db: PrismaClient, actor: { userId: string }, wigId: string) {
  const wig = await db.wIG.findUnique({ where: { id: wigId }, include: { entries: { where: { needsCheck: true }, orderBy: { createdAt: "asc" }, include: { user: { select: { name: true } }, task: { select: { title: true, outcome: true } } } } } });
  const ready = wig?.entries.filter(readyToCheck) ?? [];
  if (!wig || ready.length === 0) return;
  const { from, to } = fromAndTo(wig.currentValue, wig.entries);
  // Only the newest question about a goal stays in the bell.
  const asked = await db.notification.findMany({ where: { type: "TASK_APPROVAL_NEEDED", payloadJson: { path: ["link"], equals: goalLink(wig.id) } }, select: { id: true, payloadJson: true } });
  await db.notification.deleteMany({ where: { id: { in: asked.filter((n) => !(n.payloadJson as { answered?: boolean }).answered).map((n) => n.id) } } });
  const why = ready.slice(-5).map((e) => `${e.delta > 0 ? "+" : "−"}${num(Math.abs(e.delta))} ${[e.user?.name, e.task?.title ?? "updated by hand"].filter(Boolean).join(": ")}`);
  await notify(db, {
    userIds: await resultCheckers(db, wig),
    type: "TASK_APPROVAL_NEEDED",
    email: true,
    excludeUserId: actor.userId,
    payload: { title: `Is this right? ${wig.title}: ${from === to ? "" : `${num(from)} to `}${num(to)} ${wig.unit}`, body: why.join("\n"), link: goalLink(wig.id) },
  });
}

/** Once nothing on a goal is waiting for a yes any more, the question in everyone's bell says who answered it. */
export async function settleQuestions(db: PrismaClient, actor: { name: string }, wigId: string | null | undefined, answered = true) {
  if (!wigId) return;
  const wig = await db.wIG.findUnique({ where: { id: wigId }, include: { entries: { where: { needsCheck: true }, include: { task: { select: { outcome: true } } } } } });
  if (!wig) return;
  if (!wig.entries.some(readyToCheck)) {
    await settleNotifications(db, { type: "TASK_APPROVAL_NEEDED", orgId: wig.orgId, link: goalLink(wig.id), title: `${answered ? `${actor.name} answered this` : "Nothing left to check"}: ${wig.title} is at ${num(wig.currentValue)} ${wig.unit}` });
  }
  if (wig.parentWigId) await settleQuestions(db, actor, wig.parentWigId, answered);
}

/** A confirmed result was undone, so the people who vouched for the number should know it dropped. */
export async function tellTakenBack(db: PrismaClient, actor: { userId: string; name: string }, task: { title: string; wigId: string | null; status: string; outcome: string | null }) {
  if (!task.wigId || task.status !== "DONE" || task.outcome !== "CONFIRMED") return;
  const wig = await db.wIG.findUnique({ where: { id: task.wigId }, include: { parentWig: true } });
  if (!wig) return;
  for (const goal of passesUp(wig, wig.parentWig) ? [wig, wig.parentWig!] : [wig]) {
    await notify(db, {
      userIds: await resultCheckers(db, goal),
      type: "TASK_COMMENT",
      excludeUserId: actor.userId,
      payload: { title: `${goal.title} is back at ${num(goal.currentValue)} ${goal.unit}`, body: `${actor.name} took back “${task.title}”.`, link: goalLink(goal.id) },
    });
  }
}
