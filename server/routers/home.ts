import { router, actorProcedure } from "../trpc";
import { approvalQueueWhere, isAdmin, isOrgLeader } from "../access";
import { myMeasures } from "../scoreboard";
import { weekRange } from "../time";
import { taskListInclude } from "./tasks";

export const homeRouter = router({
  /** My Week: everything one person needs to act on today. */
  get: actorProcedure.query(async ({ ctx }) => {
    const { actor, db } = ctx;
    const range = weekRange(actor.timeZone);

    const [open, doneThisWeek, helpRequests, approvals, measures] = await Promise.all([
      db.task.findMany({
        where: { orgId: actor.orgId, assigneeId: actor.userId, status: { in: ["TODO", "IN_PROGRESS", "BLOCKED"] } },
        include: taskListInclude,
        orderBy: [{ deadline: { sort: "asc", nulls: "last" } }, { createdAt: "desc" }],
      }),
      db.task.count({
        where: { assigneeId: actor.userId, status: "DONE", completedAt: { gte: range.start, lt: range.end } },
      }),
      db.helpRequest.findMany({
        where: { helperId: actor.userId, status: "OPEN" },
        include: {
          requester: { select: { id: true, name: true } },
          task: { select: { id: true, title: true, status: true } },
        },
        orderBy: { createdAt: "desc" },
      }),
      actor.managedTeamIds.length
        ? db.task.findMany({ where: approvalQueueWhere(actor), include: taskListInclude, orderBy: { createdAt: "asc" } })
        : Promise.resolve([]),
      myMeasures(db, {
        userId: actor.userId,
        orgId: actor.orgId,
        teamIds: actor.teams.map((t) => t.teamId),
        includeOrg: isOrgLeader(actor),
        timeZone: actor.timeZone,
      }),
    ]);

    return {
      week: range,
      tasks: open,
      doneThisWeek,
      helpRequests,
      approvals,
      measures,
      checklist: await setupChecklist(ctx),
    };
  }),
});

type Step = { key: string; label: string; done: boolean; href: string };

/** Getting-started steps for whoever sets things up. Empty once everything is in place. */
async function setupChecklist({ actor, db }: { actor: import("../access").Actor; db: import("@/generated/prisma/client").PrismaClient }) {
  const groups: { title: string; steps: Step[] }[] = [];

  if (isAdmin(actor)) {
    const [teams, leaders, leads] = await Promise.all([
      db.team.count({ where: { orgId: actor.orgId, archivedAt: null } }),
      db.orgMembership.count({ where: { orgId: actor.orgId, role: "MD" } }),
      db.team.count({ where: { orgId: actor.orgId, archivedAt: null, members: { some: { role: "LEAD" } } } }),
    ]);
    groups.push({
      title: "Set up your organization",
      steps: [
        { key: "md", label: "Give someone the MD role", done: leaders > 0, href: "/dashboard/admin" },
        { key: "teams", label: "Create your teams", done: teams > 0, href: "/dashboard/admin?tab=teams" },
        { key: "leads", label: "Give every team a Team Lead", done: teams > 0 && leads === teams, href: "/dashboard/admin?tab=teams" },
      ],
    });
  }

  if (isOrgLeader(actor)) {
    const [org, wigs, lms, tasks] = await Promise.all([
      db.organization.findUniqueOrThrow({ where: { id: actor.orgId }, select: { meetingDay: true, meetingTime: true } }),
      db.wIG.count({ where: { orgId: actor.orgId, teamId: null, status: "ACTIVE" } }),
      db.leadMeasure.count({ where: { archivedAt: null, wig: { orgId: actor.orgId, teamId: null, status: "ACTIVE" } } }),
      db.task.count({ where: { orgId: actor.orgId, createdById: actor.userId, assigneeId: { not: actor.userId } } }),
    ]);
    groups.push({
      title: "Set the company's direction",
      steps: [
        { key: "wig", label: "Set at least one company goal", done: wigs > 0, href: "/dashboard/scoreboard" },
        { key: "lm", label: "Add the lead measures that drive it", done: lms > 0, href: "/dashboard/scoreboard" },
        { key: "meeting", label: "Set the weekly leadership meeting", done: org.meetingDay !== null && Boolean(org.meetingTime), href: "/dashboard/meeting?scope=leadership" },
        { key: "tasks", label: "Hand out the first tasks to your leads", done: tasks > 0, href: "/dashboard/tasks?new=1" },
      ],
    });
  }

  for (const teamId of actor.managedTeamIds) {
    const [team, wigs, lms, tasks, orgWigs] = await Promise.all([
      db.team.findUniqueOrThrow({ where: { id: teamId }, select: { name: true, meetingDay: true, meetingTime: true } }),
      db.wIG.count({ where: { teamId, status: "ACTIVE" } }),
      db.leadMeasure.count({ where: { archivedAt: null, wig: { teamId, status: "ACTIVE" } } }),
      db.task.count({ where: { createdById: actor.userId, assigneeId: { not: actor.userId } } }),
      db.wIG.count({ where: { orgId: actor.orgId, teamId: null, status: "ACTIVE" } }),
    ]);
    groups.push({
      title: `Get ${team.name} running`,
      steps: [
        {
          key: "wig",
          label: orgWigs === 0 ? "Set a team goal (waiting for the MD to set company goals)" : "Set your team goal",
          done: wigs > 0,
          href: `/dashboard/scoreboard?team=${teamId}`,
        },
        { key: "lm", label: "Add 1–3 lead measures", done: lms > 0, href: `/dashboard/scoreboard?team=${teamId}` },
        { key: "meeting", label: "Set the weekly meeting time and call link", done: team.meetingDay !== null && Boolean(team.meetingTime), href: `/dashboard/meeting?team=${teamId}` },
        { key: "tasks", label: "Assign the first tasks", done: tasks > 0, href: "/dashboard/tasks?new=1" },
      ],
    });
  }

  return groups.filter((g) => g.steps.some((s) => !s.done));
}
