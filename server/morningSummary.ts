import type { PrismaClient } from "@/generated/prisma/client";
import { approvalQueueWhere, isOrgLeader, loadActor } from "./access";
import { goalsWaitingFor, numbersToCheck } from "./goalNumbers";
import { notify } from "./notify";
import { localParts, weekRange, zonedTime } from "./time";

/** Sent from 8:00. If the server was off then, still worth sending until noon. */
const FROM_HOUR = 8;
const UNTIL_HOUR = 12;
const NAMES_SHOWN = 4;
const OPEN = ["TODO", "IN_PROGRESS", "BLOCKED"] as const;

const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
function named(label: string, titles: string[]) {
  if (titles.length === 0) return [];
  const more = titles.length - NAMES_SHOWN;
  return [`${label}: ${titles.slice(0, NAMES_SHOWN).join(", ")}${more > 0 ? ` and ${more} more` : ""}`];
}

/**
 * One message per person on working mornings: what's late, what's due, who is
 * waiting for them. Nobody hears anything when there's nothing to do. Each
 * person's day is claimed first, so overlapping runs never send it twice.
 */
export async function sendMorningSummaries(db: PrismaClient, now = new Date()) {
  const sent: string[] = [];
  const orgs = await db.organization.findMany({ select: { id: true, timezone: true } });
  for (const org of orgs) {
    const p = localParts(now, org.timezone);
    if (p.weekday === 0 || p.weekday === 6 || p.hour < FROM_HOUR || p.hour >= UNTIL_HOUR) continue;
    const today = `${p.year}-${String(p.month + 1).padStart(2, "0")}-${String(p.day).padStart(2, "0")}`;
    const day = (n: number) => zonedTime(p.year, p.month, p.day + n, 0, 0, org.timezone);
    const notYet = { deactivatedAt: null, OR: [{ lastSummaryFor: null }, { lastSummaryFor: { not: today } }] };
    const people = await db.user.findMany({ where: { ...notYet, orgMemberships: { some: { orgId: org.id } } }, select: { id: true, name: true } });

    for (const person of people) {
      const { count: claimed } = await db.user.updateMany({ where: { id: person.id, ...notYet }, data: { lastSummaryFor: today } });
      if (claimed === 0) continue;
      try {
        const summary = await summaryFor(db, person.id, { today: day(0), tomorrow: day(1), after: day(2), weekStart: weekRange(org.timezone, now).start });
        if (!summary) continue;
        await notify(db, { userIds: [person.id], type: "MORNING_SUMMARY", email: true, payload: { ...summary, link: "/dashboard" } });
        sent.push(person.name);
      } catch (error) {
        console.error(`[morning-summary] failed for ${person.id}`, error);
      }
    }
  }
  return sent;
}

async function summaryFor(db: PrismaClient, userId: string, t: { today: Date; tomorrow: Date; after: Date; weekStart: Date }) {
  const actor = await loadActor(db, userId);
  const [tasks, help, approvals, goals, numbers, team] = await Promise.all([
    db.task.findMany({ where: { orgId: actor.orgId, assigneeId: userId, status: { in: [...OPEN] }, OR: [{ status: "BLOCKED" }, { deadline: { lt: t.after } }] }, select: { title: true, status: true, deadline: true }, orderBy: { deadline: "asc" } }),
    db.helpRequest.findMany({ where: { helperId: userId, status: "OPEN" }, select: { requester: { select: { name: true } }, task: { select: { title: true } } } }),
    actor.managedTeamIds.length ? db.task.count({ where: approvalQueueWhere(actor) }) : 0,
    goalsWaitingFor(db, actor.orgId, userId, t.weekStart),
    numbersToCheck(db, actor),
    actor.managedTeamIds.length || isOrgLeader(actor)
      ? db.task.findMany({
          where: {
            orgId: actor.orgId,
            assigneeId: { not: userId },
            status: { in: [...OPEN] },
            OR: [{ status: "BLOCKED" }, { deadline: { lt: t.today } }],
            ...(isOrgLeader(actor) ? {} : { assignee: { teamMemberships: { some: { teamId: { in: actor.managedTeamIds } } } } }),
          },
          select: { status: true, deadline: true },
        })
      : [],
  ]);
  const within = (from: Date | null, to: Date) => tasks.filter((x) => x.deadline && (!from || x.deadline >= from) && x.deadline < to).map((x) => x.title);
  const late = within(null, t.today);
  const today = within(t.today, t.tomorrow);
  const tomorrow = within(t.tomorrow, t.after);
  const stuck = tasks.filter((x) => x.status === "BLOCKED").map((x) => x.title);
  const questions = approvals + goals.length + numbers.length + help.length;
  const teamStuck = team.filter((x) => x.status === "BLOCKED").length;
  const teamLate = team.filter((x) => x.deadline && x.deadline < t.today).length;

  const headline = [
    late.length && `${late.length} late`,
    today.length && `${today.length} due today`,
    questions && `${count(questions, "thing is", "things are")} waiting for you`,
    !late.length && !today.length && tomorrow.length && `${tomorrow.length} due tomorrow`,
    !late.length && !today.length && !questions && stuck.length && `${stuck.length} stuck`,
    !late.length && !today.length && !questions && !tomorrow.length && !stuck.length && (teamLate || teamStuck) && "Your team needs you",
  ].filter(Boolean);
  if (headline.length === 0) return null;

  const body = [
    ...named("Late", late),
    ...named("Due today", today),
    ...named("Due tomorrow", tomorrow),
    ...named("You're stuck on", stuck),
    ...help.slice(0, NAMES_SHOWN).map((h) => `${h.requester.name} needs your help: ${h.task.title}`),
    approvals ? `${count(approvals, "task")} to approve` : null,
    goals.length + numbers.length ? `${count(goals.length + numbers.length, "goal number")} to check` : null,
    teamLate || teamStuck ? `${isOrgLeader(actor) ? "In the company" : "On your team"}: ${[teamLate && `${teamLate} late`, teamStuck && `${teamStuck} stuck`].filter(Boolean).join(", ")}` : null,
  ].filter(Boolean);
  return { title: `Good morning. ${headline.join(", ")}`, body: body.join("\n") };
}
