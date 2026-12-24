/**
 * Scoreboard maths. Lead measures are counted from DONE tasks linked to them,
 * in the week they were completed. Org lead measures also count everything on
 * the team lead measures that feed them. See docs/PRODUCT_SPEC.md §1 and §5.
 */
import type { PrismaClient, TargetType, WIGStatus } from "@/generated/prisma/client";
import { TARGET_ROLES } from "./access";
import { companyConfirmers, fromAndTo, passesUp, readyToCheck, teamConfirmer } from "./goalNumbers";
import { localParts, weekPace, weekRange, zonedTime } from "./time";

export type Health = "green" | "amber" | "red" | "neutral";
export type WigTrend = "achieved" | "on_track" | "at_risk" | "behind";

const OPEN_STATUSES = ["TODO", "IN_PROGRESS", "BLOCKED"] as const;

export function healthFromRatio(ratio: number | null): Health {
  if (ratio === null || !Number.isFinite(ratio)) return "neutral";
  if (ratio >= 0.9) return "green";
  if (ratio >= 0.6) return "amber";
  return "red";
}

export function wigHealth(
  wig: { fromValue: number; toValue: number; currentValue: number; createdAt: Date; deadline: Date; status: WIGStatus },
  now = new Date(),
) {
  const span = wig.toValue - wig.fromValue;
  const progress = span === 0 ? 1 : Math.max(0, Math.min(1, (wig.currentValue - wig.fromValue) / span));
  const total = wig.deadline.getTime() - wig.createdAt.getTime();
  const expected = total <= 0 ? 1 : Math.max(0, Math.min(1, (now.getTime() - wig.createdAt.getTime()) / total));
  const daysLeft = Math.ceil((wig.deadline.getTime() - now.getTime()) / 86400000);

  let trend: WigTrend;
  if (progress >= 1 || wig.status === "ACHIEVED") trend = "achieved";
  else if (progress >= expected - 0.05) trend = "on_track";
  else if (progress >= expected - 0.15 && daysLeft > 0) trend = "at_risk";
  else trend = "behind";

  return { progress, expected, daysLeft, trend };
}

/** Sum of DONE linked task values per lead measure and per person, within the range. */
export async function measureActuals(db: PrismaClient, leadMeasureIds: string[], range: { start: Date; end: Date }) {
  const totals = new Map<string, number>();
  const byPerson = new Map<string, Map<string, number>>();
  if (leadMeasureIds.length === 0) return { totals, byPerson };

  const rows = await db.task.groupBy({
    by: ["leadMeasureId", "assigneeId"],
    where: {
      leadMeasureId: { in: leadMeasureIds },
      status: "DONE",
      completedAt: { gte: range.start, lt: range.end },
    },
    _sum: { countValue: true },
  });

  for (const row of rows) {
    if (!row.leadMeasureId) continue;
    const value = row._sum.countValue ?? 0;
    totals.set(row.leadMeasureId, (totals.get(row.leadMeasureId) ?? 0) + value);
    const people = byPerson.get(row.leadMeasureId) ?? new Map<string, number>();
    people.set(row.assigneeId, (people.get(row.assigneeId) ?? 0) + value);
    byPerson.set(row.leadMeasureId, people);
  }
  return { totals, byPerson };
}

function measureTarget(lm: { target: number; targetType: TargetType }, peopleCount: number) {
  return lm.targetType === "PER_PERSON" ? lm.target * Math.max(peopleCount, 1) : lm.target;
}

function paceRatio(actual: number, target: number, pace: number) {
  if (target <= 0) return null;
  if (pace <= 0) return actual > 0 ? 1 : null;
  return actual / (target * pace);
}

async function personTaskStats(db: PrismaClient, userIds: string[], range: { start: Date; end: Date }, timeZone: string, now: Date) {
  const stats = new Map<string, { done: number; open: number; overdue: number; blocked: number }>();
  for (const id of userIds) stats.set(id, { done: 0, open: 0, overdue: 0, blocked: 0 });
  if (userIds.length === 0) return stats;

  const [done, open] = await Promise.all([
    db.task.groupBy({
      by: ["assigneeId"],
      where: { assigneeId: { in: userIds }, status: "DONE", completedAt: { gte: range.start, lt: range.end } },
      _count: { _all: true },
    }),
    db.task.findMany({
      where: { assigneeId: { in: userIds }, status: { in: [...OPEN_STATUSES] } },
      select: { assigneeId: true, status: true, deadline: true },
    }),
  ]);

  // Late means its day has passed, the same as on the Tasks page. Due today is not late yet.
  const t = localParts(now, timeZone);
  const today = zonedTime(t.year, t.month, t.day, 0, 0, timeZone);
  for (const row of done) {
    const s = stats.get(row.assigneeId);
    if (s) s.done = row._count._all;
  }
  for (const task of open) {
    const s = stats.get(task.assigneeId);
    if (!s) continue;
    s.open += 1;
    if (task.status === "BLOCKED") s.blocked += 1;
    if (task.deadline && task.deadline < today) s.overdue += 1;
  }
  return stats;
}

/** Results people are still working on, and changes to the number nobody has confirmed yet. */
async function goalMovement(db: PrismaClient, wigIds: string[]) {
  const [open, unchecked] = await Promise.all([
    db.task.groupBy({ by: ["wigId"], where: { wigId: { in: wigIds }, status: { in: [...OPEN_STATUSES] } }, _count: true }),
    db.goalEntry.findMany({ where: { wigId: { in: wigIds }, needsCheck: true }, select: { wigId: true, delta: true, viaWigId: true, task: { select: { outcome: true } } } }),
  ]);
  return (wig: { id: string; currentValue: number }, from = [wig.id]) => {
    const waiting = unchecked.filter((e) => e.wigId === wig.id);
    return {
      working: open.filter((r) => r.wigId && from.includes(r.wigId)).reduce((n, r) => n + r._count, 0),
      /** The number has moved since someone last vouched for it. */
      unconfirmed: waiting.length ? { from: fromAndTo(wig.currentValue, waiting).from, askingLead: !waiting.some(readyToCheck) } : null,
    };
  };
}

// ─── Team scoreboard ────────────────────────────────────────────────────────

export async function teamScoreboard(db: PrismaClient, teamId: string, timeZone: string, weeksAgo = 0, now = new Date()) {
  const range = weekRange(timeZone, now, weeksAgo);
  const pace = weekPace(timeZone, now, weeksAgo);

  const team = await db.team.findUniqueOrThrow({
    where: { id: teamId },
    select: {
      id: true,
      name: true,
      slug: true,
      members: {
        select: { role: true, user: { select: { id: true, name: true } } },
        orderBy: { joinedAt: "asc" },
      },
      wigs: {
        where: { status: "ACTIVE" },
        orderBy: { createdAt: "asc" },
        include: {
          parentWig: { select: { id: true, title: true, source: true, status: true, unit: true } },
          leadMeasures: {
            where: { archivedAt: null },
            orderBy: { createdAt: "asc" },
            include: { parentLeadMeasure: { select: { id: true, name: true } } },
          },
        },
      },
    },
  });

  const roleOrder = { LEAD: 0, DEPUTY: 1, MEMBER: 2 } as const;
  const members = [...team.members].sort((a, b) => roleOrder[a.role] - roleOrder[b.role]);
  const targetPeople = members.filter((m) => TARGET_ROLES.includes(m.role));
  const lmIds = team.wigs.flatMap((w) => w.leadMeasures.map((lm) => lm.id));
  const { totals, byPerson } = await measureActuals(db, lmIds, range);
  const stats = await personTaskStats(db, members.map((m) => m.user.id), range, timeZone, now);

  const movement = await goalMovement(db, team.wigs.map((w) => w.id));

  const wigs = team.wigs.map((wig) => ({
    ...movement(wig),
    id: wig.id,
    title: wig.title,
    description: wig.description,
    fromValue: wig.fromValue,
    toValue: wig.toValue,
    currentValue: wig.currentValue,
    unit: wig.unit,
    deadline: wig.deadline,
    valueUpdatedAt: wig.valueUpdatedAt,
    parentWig: wig.parentWig && { id: wig.parentWig.id, title: wig.parentWig.title },
    source: wig.source,
    confirmerId: wig.confirmerId,
    confirmer: teamConfirmer(wig.confirmerId, members),
    addsToParent: wig.addsToParent,
    movesCompany: passesUp(wig, wig.parentWig),
    health: wigHealth(wig, now),
    leadMeasures: wig.leadMeasures.map((lm) => {
      const actual = totals.get(lm.id) ?? 0;
      const target = measureTarget(lm, targetPeople.length);
      const people = byPerson.get(lm.id) ?? new Map();
      return {
        id: lm.id,
        name: lm.name,
        description: lm.description,
        unit: lm.unit,
        target: lm.target,
        targetType: lm.targetType,
        teamTarget: target,
        actual,
        health: healthFromRatio(paceRatio(actual, target, pace)),
        feeds: lm.parentLeadMeasure,
        byPerson: members.map((m) => ({ userId: m.user.id, value: people.get(m.user.id) ?? 0 })),
      };
    }),
  }));

  const perPersonMeasures = wigs.flatMap((w) => w.leadMeasures).filter((lm) => lm.targetType === "PER_PERSON");

  const people = members.map((m) => {
    const s = stats.get(m.user.id)!;
    const carriesTargets = TARGET_ROLES.includes(m.role) && perPersonMeasures.length > 0;
    const measures = carriesTargets
      ? perPersonMeasures.map((lm) => ({
          leadMeasureId: lm.id,
          name: lm.name,
          unit: lm.unit,
          actual: lm.byPerson.find((p) => p.userId === m.user.id)?.value ?? 0,
          target: lm.target,
        }))
      : [];
    const score = measures.length
      ? measures.reduce((sum, x) => sum + Math.min(x.actual / x.target, 1), 0) / measures.length
      : null;

    let health: Health;
    if (score !== null) {
      health = healthFromRatio(pace > 0 ? score / pace : score > 0 ? 1 : null);
    } else {
      health = s.overdue >= 3 ? "red" : s.overdue > 0 || s.blocked > 0 ? "amber" : s.open + s.done > 0 ? "green" : "neutral";
    }
    if (health === "green" && s.overdue >= 3) health = "amber";

    return { userId: m.user.id, name: m.user.name, role: m.role, measures, score, ...s, health };
  });

  return { team: { id: team.id, name: team.name, slug: team.slug }, range, pace, wigs, people };
}

// ─── Org scoreboard ─────────────────────────────────────────────────────────

export async function orgScoreboard(db: PrismaClient, orgId: string, timeZone: string, weeksAgo = 0, now = new Date()) {
  const range = weekRange(timeZone, now, weeksAgo);
  const pace = weekPace(timeZone, now, weeksAgo);

  const [orgWigs, teams] = await Promise.all([
    db.wIG.findMany({
      where: { orgId, teamId: null, status: "ACTIVE" },
      orderBy: { createdAt: "asc" },
      include: {
        leadMeasures: {
          where: { archivedAt: null },
          orderBy: { createdAt: "asc" },
          include: {
            feeders: {
              where: { archivedAt: null, wig: { status: "ACTIVE" } },
              select: { id: true, name: true, wig: { select: { team: { select: { id: true, name: true } } } } },
            },
          },
        },
        childWigs: {
          where: { status: "ACTIVE" },
          include: { team: { select: { id: true, name: true } } },
          orderBy: { createdAt: "asc" },
        },
      },
    }),
    db.team.findMany({
      where: { orgId, archivedAt: null },
      orderBy: { name: "asc" },
      select: {
        id: true,
        name: true,
        slug: true,
        members: { select: { role: true, user: { select: { id: true, name: true } } } },
        wigs: {
          where: { status: "ACTIVE" },
          include: { leadMeasures: { where: { archivedAt: null } } },
        },
        meetings: { where: { endedAt: { not: null } }, orderBy: { startedAt: "desc" }, take: 1, select: { startedAt: true } },
      },
    }),
  ]);

  const orgLmIds = orgWigs.flatMap((w) => w.leadMeasures.map((lm) => lm.id));
  const feederIds = orgWigs.flatMap((w) => w.leadMeasures.flatMap((lm) => lm.feeders.map((f) => f.id)));
  const teamLmIds = teams.flatMap((t) => t.wigs.flatMap((w) => w.leadMeasures.map((lm) => lm.id)));
  const { totals } = await measureActuals(db, [...new Set([...orgLmIds, ...feederIds, ...teamLmIds])], range);

  const company = await companyConfirmers(db, orgId);

  const movement = await goalMovement(db, orgWigs.flatMap((w) => [w.id, ...w.childWigs.map((c) => c.id)]));

  const wigs = orgWigs.map((wig) => ({
    ...movement(wig, [wig.id, ...wig.childWigs.filter((c) => passesUp(c, wig)).map((c) => c.id)]),
    id: wig.id,
    title: wig.title,
    description: wig.description,
    fromValue: wig.fromValue,
    toValue: wig.toValue,
    currentValue: wig.currentValue,
    unit: wig.unit,
    deadline: wig.deadline,
    valueUpdatedAt: wig.valueUpdatedAt,
    source: wig.source,
    confirmerId: wig.confirmerId,
    confirmer: company.resolve(wig.confirmerId),
    health: wigHealth(wig, now),
    teamWigs: wig.childWigs.map((child) => ({
      id: child.id,
      title: child.title,
      team: child.team,
      fromValue: child.fromValue,
      toValue: child.toValue,
      currentValue: child.currentValue,
      unit: child.unit,
      movesCompany: passesUp(child, wig),
      health: wigHealth(child, now),
    })),
    leadMeasures: wig.leadMeasures.map((lm) => {
      const direct = totals.get(lm.id) ?? 0;
      const contributions = lm.feeders.map((f) => ({
        leadMeasureId: f.id,
        name: f.name,
        team: f.wig.team,
        value: totals.get(f.id) ?? 0,
      }));
      const actual = direct + contributions.reduce((sum, c) => sum + c.value, 0);
      const target = lm.target;
      return {
        id: lm.id,
        name: lm.name,
        description: lm.description,
        unit: lm.unit,
        target,
        targetType: lm.targetType,
        actual,
        direct,
        contributions,
        health: healthFromRatio(paceRatio(actual, target, pace)),
      };
    }),
  }));

  const allMemberIds = [...new Set(teams.flatMap((t) => t.members.map((m) => m.user.id)))];
  const stats = await personTaskStats(db, allMemberIds, range, timeZone, now);

  const teamRows = teams.map((team) => {
    const targetPeople = team.members.filter((m) => TARGET_ROLES.includes(m.role)).length;
    const lms = team.wigs.flatMap((w) => w.leadMeasures);
    const ratios = lms
      .map((lm) => {
        const target = measureTarget(lm, targetPeople);
        return target > 0 ? Math.min((totals.get(lm.id) ?? 0) / target, 1) : null;
      })
      .filter((r): r is number => r !== null);
    const hitRate = ratios.length ? ratios.reduce((a, b) => a + b, 0) / ratios.length : null;

    const trends = team.wigs.map((w) => wigHealth(w, now).trend);
    const worstTrend: WigTrend | null = trends.includes("behind")
      ? "behind"
      : trends.includes("at_risk")
        ? "at_risk"
        : trends.length
          ? "on_track"
          : null;

    const memberStats = team.members.map((m) => stats.get(m.user.id)!);
    const overdue = memberStats.reduce((a, s) => a + s.overdue, 0);
    const blocked = memberStats.reduce((a, s) => a + s.blocked, 0);

    let health = healthFromRatio(hitRate === null ? null : pace > 0 ? hitRate / pace : hitRate > 0 ? 1 : null);
    if (worstTrend === "behind" && health === "green") health = "amber";
    if (team.wigs.length === 0) health = "neutral";

    return {
      id: team.id,
      name: team.name,
      slug: team.slug,
      lead: team.members.find((m) => m.role === "LEAD")?.user ?? null,
      deputy: team.members.find((m) => m.role === "DEPUTY")?.user ?? null,
      memberCount: team.members.length,
      wigCount: team.wigs.length,
      wigTrend: worstTrend,
      hitRate,
      overdue,
      blocked,
      lastMeetingAt: team.meetings[0]?.startedAt ?? null,
      health,
    };
  });

  return { range, pace, wigs, teams: teamRows };
}

/** The current user's own weekly lead measures (My Week). */
export async function myMeasures(
  db: PrismaClient,
  args: { userId: string; orgId: string; teamIds: string[]; includeOrg: boolean; timeZone: string },
  now = new Date(),
) {
  const range = weekRange(args.timeZone, now);
  const pace = weekPace(args.timeZone, now);

  const lms = await db.leadMeasure.findMany({
    where: {
      archivedAt: null,
      wig: {
        status: "ACTIVE",
        orgId: args.orgId,
        OR: [{ teamId: { in: args.teamIds } }, ...(args.includeOrg ? [{ teamId: null }] : [])],
      },
    },
    orderBy: { createdAt: "asc" },
    include: {
      wig: {
        select: {
          id: true,
          title: true,
          teamId: true,
          team: { select: { name: true, members: { select: { role: true, userId: true } } } },
        },
      },
      feeders: { where: { archivedAt: null }, select: { id: true } },
    },
  });

  const ids = [...new Set(lms.flatMap((lm) => [lm.id, ...lm.feeders.map((f) => f.id)]))];
  const { totals, byPerson } = await measureActuals(db, ids, range);

  return lms
    .map((lm) => {
      const seat = lm.wig.team?.members.find((m) => m.userId === args.userId);
      const personal = lm.targetType === "PER_PERSON" && seat && TARGET_ROLES.includes(seat.role);
      const teamPeople = lm.wig.team?.members.filter((m) => TARGET_ROLES.includes(m.role)).length ?? 0;
      const actual = personal
        ? byPerson.get(lm.id)?.get(args.userId) ?? 0
        : (totals.get(lm.id) ?? 0) + lm.feeders.reduce((sum, f) => sum + (totals.get(f.id) ?? 0), 0);
      const target = personal ? lm.target : measureTarget(lm, teamPeople);
      return {
        id: lm.id,
        name: lm.name,
        unit: lm.unit,
        wigTitle: lm.wig.title,
        teamName: lm.wig.team?.name ?? null,
        scope: personal ? ("me" as const) : lm.wig.teamId ? ("team" as const) : ("org" as const),
        actual,
        target,
        health: healthFromRatio(paceRatio(actual, target, pace)),
      };
    })
    .filter((m) => m.target > 0);
}
