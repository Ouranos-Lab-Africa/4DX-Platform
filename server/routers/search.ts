import { z } from "zod";
import type { Prisma } from "@/generated/prisma/client";
import { assignMode, isOrgLeader, isAdmin, visibleTaskWhere } from "../access";
import { dateWords, findIn, monthOf, plain, weekdayName } from "../find";
import { localParts, zonedTime } from "../time";
import { actorProcedure, router } from "../trpc";
import { taskListInclude } from "./tasks";

const ROLE = { ADMIN: "Admin", MD: "MD", MD_ASSISTANT: "MD Assistant", MEMBER: "Member" } as const;
const SEAT = { LEAD: "Team Lead", DEPUTY: "Deputy", MEMBER: "Member" } as const;
const UNFINISHED = ["TODO", "IN_PROGRESS", "BLOCKED", "AWAITING_APPROVAL"] as const;
const GOAL_STATE = { ACTIVE: ["active", "open", "goal"], ACHIEVED: ["reached", "achieved", "closed", "goal"], MISSED: ["missed", "closed", "goal"], ABANDONED: ["dropped", "closed", "goal"] } as const;

/** Words people use for how a task is going. */
function stateWhere(word: string, now: Date, timeZone: string): Prisma.TaskWhereInput[] {
  const is = (...names: string[]) => word.length >= 3 && names.some((n) => n.startsWith(word));
  const { year, month, day } = localParts(now, timeZone);
  const start = (plus: number) => zonedTime(year, month, day + plus, 0, 0, timeZone);
  const open = { status: { in: [...UNFINISHED] } };
  const out: Prisma.TaskWhereInput[] = [];
  if (is("stuck", "blocked")) out.push({ status: "BLOCKED" });
  if (is("done", "finished", "completed")) out.push({ status: "DONE" });
  if (is("started", "doing", "progress")) out.push({ status: "IN_PROGRESS" });
  if (is("todo", "unfinished", "open")) out.push(open);
  if (is("approval", "waiting")) out.push({ status: "AWAITING_APPROVAL" });
  if (is("declined")) out.push({ status: "DECLINED" });
  if (is("late", "overdue")) out.push({ ...open, deadline: { lt: now } });
  if (is("today")) out.push({ ...open, deadline: { gte: start(0), lt: start(1) } });
  if (is("tomorrow")) out.push({ ...open, deadline: { gte: start(1), lt: start(2) } });
  if (is("repeats", "repeating")) out.push({ repeat: { not: null } });
  const m = monthOf(word);
  if (m >= 0) out.push(...[year - 1, year, year + 1].map((y) => ({ deadline: { gte: zonedTime(y, m, 1, 0, 0, timeZone), lt: zonedTime(y, m + 1, 1, 0, 0, timeZone) } })));
  return out;
}

export const searchRouter = router({
  /** One box for the whole app. Each kind of thing keeps to what this person may open. */
  all: actorProcedure.input(z.object({ q: z.string().trim().min(2).max(100) })).query(async ({ ctx, input }) => {
    const { actor, db } = ctx;
    const q = input.q;
    const now = new Date();
    const tz = actor.timeZone;
    const seesAll = isOrgLeader(actor) || isAdmin(actor);
    const seesCompany = seesAll || actor.leadTeamIds.length > 0;
    const myTeams = actor.teams.map((t) => t.teamId);
    const teamScope = seesAll ? {} : { id: { in: myTeams } };
    /** Things that belong to a team, or to the company when teamId is null. */
    const inScope = seesAll ? {} : { OR: [{ teamId: { in: myTeams } }, ...(seesCompany ? [{ teamId: null }] : [])] };

    // ── Tasks: the database looks, because there can be thousands. ──
    const words = plain(q).split(" ").filter(Boolean).slice(0, 8);
    const typed = q.split(/\s+/).slice(0, 8);
    const has = (w: string) => ({ contains: w.replace(/[\\%_]/g, "\\$&"), mode: "insensitive" as const });
    const dayOfMonth = words.find((w) => /^\d{1,2}$/.test(w));
    const monthWord = words.find((w) => monthOf(w) >= 0);
    // "27 dec" is one thing: a day.
    const theDay = dayOfMonth && monthWord ? { d: Number(dayOfMonth), m: monthOf(monthWord) } : null;
    const sameDay = theDay
      ? [-1, 0, 1].map((n) => {
          const y = localParts(now, tz).year + n;
          return { deadline: { gte: zonedTime(y, theDay.m, theDay.d, 0, 0, tz), lt: zonedTime(y, theDay.m, theDay.d + 1, 0, 0, tz) } };
        })
      : [];
    const anywhere = (w: string): Prisma.TaskWhereInput => ({
      OR: [
        { title: has(w) },
        { description: has(w) },
        { resultNote: has(w) },
        { declineReason: has(w) },
        { assignee: { name: has(w) } },
        { assignee: { email: has(w) } },
        { assignee: { teamMemberships: { some: { team: { name: has(w), archivedAt: null } } } } },
        { createdBy: { name: has(w) } },
        { parentTask: { title: has(w) } },
        { leadMeasure: { name: has(w) } },
        { wig: { title: has(w) } },
        { comments: { some: { OR: [{ body: has(w) }, { author: { name: has(w) } }] } } },
        { helpRequests: { some: { OR: [{ message: has(w) }, { helper: { name: has(w) } }] } } },
        ...(theDay && (w.toLowerCase() === dayOfMonth || w.toLowerCase() === monthWord) ? sameDay : stateWhere(w.toLowerCase(), now, tz)),
      ],
    });
    const taskInclude = { ...taskListInclude, comments: { where: { OR: typed.map((w) => ({ body: has(w) })) }, orderBy: { createdAt: "desc" as const }, take: 1, select: { body: true, author: { select: { name: true } } } } };

    const [tasks, members, teams, goals, targets, meetings, notes] = await Promise.all([
      db.task.findMany({ where: { AND: [visibleTaskWhere(actor), ...typed.map(anywhere)] }, include: taskInclude, orderBy: { updatedAt: "desc" }, take: 80 }),
      db.orgMembership.findMany({
        where: { orgId: actor.orgId, ...(isAdmin(actor) ? {} : { user: { deactivatedAt: null } }) },
        orderBy: { user: { name: "asc" } },
        select: { role: true, user: { select: { id: true, name: true, email: true, deactivatedAt: true, teamMemberships: { where: { team: { archivedAt: null } }, select: { role: true, teamId: true, team: { select: { id: true, name: true } } } } } } },
      }),
      db.team.findMany({
        where: { orgId: actor.orgId, archivedAt: null, ...teamScope },
        orderBy: { name: "asc" },
        select: { id: true, name: true, description: true, meetingDay: true, meetingTime: true, members: { where: { role: { in: ["LEAD", "DEPUTY"] } }, select: { role: true, user: { select: { name: true } } } }, _count: { select: { members: true } } },
      }),
      db.wIG.findMany({
        where: { orgId: actor.orgId, ...inScope },
        orderBy: [{ status: "asc" }, { createdAt: "desc" }],
        take: 300,
        select: { id: true, title: true, description: true, unit: true, status: true, currentValue: true, toValue: true, deadline: true, team: { select: { name: true } }, createdBy: { select: { name: true } } },
      }),
      db.leadMeasure.findMany({
        where: { archivedAt: null, wig: { orgId: actor.orgId, status: "ACTIVE", ...inScope } },
        orderBy: { name: "asc" },
        take: 300,
        select: { id: true, name: true, description: true, unit: true, target: true, targetType: true, wig: { select: { title: true, team: { select: { name: true } } } } },
      }),
      db.meeting.findMany({
        where: { orgId: actor.orgId, endedAt: { not: null }, ...inScope },
        orderBy: { startedAt: "desc" },
        take: 300,
        select: { id: true, teamId: true, startedAt: true, notes: true, team: { select: { name: true } }, attendees: { select: { user: { select: { name: true } } } } },
      }),
      db.notification.findMany({ where: { userId: actor.userId }, orderBy: { createdAt: "desc" }, take: 300 }),
    ]);

    // Nothing as typed? Maybe a letter is wrong.
    const found = tasks.length > 0 ? tasks : findIn(
      await db.task.findMany({ where: visibleTaskWhere(actor), include: { ...taskInclude, comments: { take: 0, select: { body: true, author: { select: { name: true } } } } }, orderBy: { updatedAt: "desc" }, take: 500 }),
      q,
      (t) => ({ text: [t.title, t.assignee.name] }),
    ).map((h) => h.item);
    const inTitle = (title: string) => words.every((w) => plain(title).includes(w));
    // Unfinished work first, and a match in the title before a match anywhere else.
    const rank = (t: (typeof found)[number]) => (t.status === "DONE" || t.status === "DECLINED" ? 2 : 0) + (inTitle(t.title) ? 0 : 1);
    const best = [...found].sort((a, b) => rank(a) - rank(b)).slice(0, 30);

    const company = "Company";
    return {
      tasks: best.map(({ comments, ...t }) => ({ ...t, guess: tasks.length === 0, titleHit: inTitle(t.title), said: !inTitle(t.title) && comments[0] ? { by: comments[0].author.name, body: comments[0].body.slice(0, 160) } : null })),
      people: findIn(members, q, ({ role, user: u }) => ({
        text: [u.name, u.email, ...u.teamMemberships.map((t) => t.team.name)],
        facts: [ROLE[role], ...u.teamMemberships.flatMap((t) => [SEAT[t.role], `${t.team.name} ${SEAT[t.role]}`]), u.teamMemberships.length === 0 && role === "MEMBER" ? "No team" : null, u.deactivatedAt ? "Switched off" : null],
      })).slice(0, 30).map(({ item: { role, user: u }, score }) => ({
        score,
        id: u.id,
        name: u.name,
        email: u.email,
        orgRole: role,
        off: Boolean(u.deactivatedAt),
        teams: u.teamMemberships.map((t) => ({ id: t.team.id, name: t.team.name, role: t.role })),
        assign: u.deactivatedAt ? null : assignMode(actor, { userId: u.id, orgRole: role, teams: u.teamMemberships }),
      })),
      teams: findIn(teams, q, (t) => ({
        text: [t.name, t.description],
        facts: ["Team", ...t.members.flatMap((m) => [m.user.name, SEAT[m.role]]), weekdayName(t.meetingDay), t.meetingTime],
      })).slice(0, 15).map(({ item: t, score }) => ({ score, id: t.id, name: t.name, lead: t.members.find((m) => m.role === "LEAD")?.user.name ?? null, size: t._count.members })),
      goals: findIn(goals, q, (g) => ({
        text: [g.title, g.description, g.unit],
        facts: [g.team?.name ?? company, g.createdBy.name, ...GOAL_STATE[g.status], ...dateWords(g.deadline, tz)],
      })).slice(0, 20).map(({ item: g, score }) => ({ score, id: g.id, title: g.title, status: g.status, now: g.currentValue, to: g.toValue, unit: g.unit, deadline: g.deadline, team: g.team?.name ?? null })),
      targets: findIn(targets, q, (m) => ({
        text: [m.name, m.description, m.unit],
        facts: ["Weekly target", m.wig.team?.name ?? company, m.wig.title],
      })).slice(0, 20).map(({ item: m, score }) => ({ score, id: m.id, name: m.name, unit: m.unit, target: m.target, each: m.targetType === "PER_PERSON", team: m.wig.team?.name ?? null })),
      meetings: findIn(meetings, q, (m) => ({
        text: [`${m.team?.name ?? "Leadership"} meeting`, m.notes],
        facts: [...m.attendees.map((a) => a.user.name), ...dateWords(m.startedAt, tz), m.notes ? "notes" : null],
      })).slice(0, 15).map(({ item: m, score }) => ({ score, id: m.id, teamId: m.teamId, name: m.team?.name ?? "Leadership", startedAt: m.startedAt, notes: m.notes?.slice(0, 160) ?? null, people: m.attendees.length })),
      messages: findIn(notes, q, (n) => {
        const p = (n.payloadJson ?? {}) as { title?: string; body?: string };
        return { text: [p.title, p.body], facts: dateWords(n.createdAt, tz) };
      }).slice(0, 15).map(({ item: n, score }) => {
        const p = (n.payloadJson ?? {}) as { title?: string; body?: string; link?: string; answered?: boolean };
        return { score, id: n.id, read: Boolean(n.readAt), createdAt: n.createdAt, title: p.title ?? "Your password was changed", body: p.body, link: p.link, answered: p.answered };
      }),
    };
  }),
});
