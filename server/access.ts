/**
 * Roles and permissions — the single place that encodes who can do what.
 * See docs/PRODUCT_SPEC.md §2.
 */
import { TRPCError } from "@trpc/server";
import type { Prisma, PrismaClient, OrgRole, TeamRole } from "@/generated/prisma/client";
import { safeTimeZone } from "./time";

export type TeamSeat = { teamId: string; role: TeamRole };

export type Actor = {
  userId: string;
  name: string;
  email: string;
  orgId: string;
  orgSlug: string;
  orgName: string;
  timeZone: string;
  orgRole: OrgRole;
  teams: TeamSeat[];
  /** Teams where the actor is LEAD. */
  leadTeamIds: string[];
  /** Teams where the actor is DEPUTY. */
  deputyTeamIds: string[];
  /** Teams the actor runs (LEAD or DEPUTY). */
  managedTeamIds: string[];
};

/** Someone the actor might assign a task to. */
export type Profile = { userId: string; orgRole: OrgRole; teams: TeamSeat[] };

export type AssignMode = "SELF" | "DIRECT" | "APPROVAL";

export async function loadActor(db: PrismaClient, userId: string): Promise<Actor> {
  const user = await db.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      name: true,
      email: true,
      orgMemberships: {
        orderBy: { id: "asc" },
        take: 1,
        select: { role: true, org: { select: { id: true, slug: true, name: true, timezone: true } } },
      },
      teamMemberships: {
        where: { team: { archivedAt: null } },
        select: { teamId: true, role: true },
      },
    },
  });

  if (!user) throw new TRPCError({ code: "UNAUTHORIZED", message: "User not found." });
  const membership = user.orgMemberships[0];
  if (!membership) {
    throw new TRPCError({ code: "FORBIDDEN", message: "You're not in a company on 4DX yet. Ask your Admin to add you." });
  }

  const teams = user.teamMemberships;
  const leadTeamIds = teams.filter((t) => t.role === "LEAD").map((t) => t.teamId);
  const deputyTeamIds = teams.filter((t) => t.role === "DEPUTY").map((t) => t.teamId);

  return {
    userId: user.id,
    name: user.name,
    email: user.email,
    orgId: membership.org.id,
    orgSlug: membership.org.slug,
    orgName: membership.org.name,
    timeZone: safeTimeZone(membership.org.timezone),
    orgRole: membership.role,
    teams,
    leadTeamIds,
    deputyTeamIds,
    managedTeamIds: [...leadTeamIds, ...deputyTeamIds],
  };
}

export async function loadProfile(db: PrismaClient, orgId: string, userId: string): Promise<Profile | null> {
  const membership = await db.orgMembership.findUnique({
    where: { userId_orgId: { userId, orgId } },
    select: {
      role: true,
      user: {
        select: {
          deactivatedAt: true,
          teamMemberships: {
            where: { team: { orgId, archivedAt: null } },
            select: { teamId: true, role: true },
          },
        },
      },
    },
  });
  if (!membership || membership.user.deactivatedAt) return null;
  return { userId, orgRole: membership.role, teams: membership.user.teamMemberships };
}

// ─── Role checks ────────────────────────────────────────────────────────────

/** MD or MD Assistant: owns org goals and sees everything. */
export function isOrgLeader(actor: Actor) {
  return actor.orgRole === "MD" || actor.orgRole === "MD_ASSISTANT";
}

export function isAdmin(actor: Actor) {
  return actor.orgRole === "ADMIN";
}

export function managesTeam(actor: Actor, teamId: string) {
  return actor.managedTeamIds.includes(teamId);
}

export function memberOfTeam(actor: Actor, teamId: string) {
  return actor.teams.some((t) => t.teamId === teamId);
}

export function requireOrgLeader(actor: Actor) {
  if (!isOrgLeader(actor)) {
    throw new TRPCError({ code: "FORBIDDEN", message: "Only the MD or MD Assistant can do this." });
  }
}

export function requireAdmin(actor: Actor) {
  if (!isAdmin(actor)) {
    throw new TRPCError({ code: "FORBIDDEN", message: "Only an Admin can do this." });
  }
}

export function requireTeamManager(actor: Actor, teamId: string) {
  if (!managesTeam(actor, teamId)) {
    throw new TRPCError({ code: "FORBIDDEN", message: "Only the Team Lead or Deputy can do this." });
  }
}

/** Can view a team's pages (scoreboard, meeting, members). */
export function canViewTeam(actor: Actor, teamId: string) {
  return isOrgLeader(actor) || isAdmin(actor) || memberOfTeam(actor, teamId);
}

// ─── Assignment ─────────────────────────────────────────────────────────────

/**
 * How `actor` may give a task to `target`, or null if not allowed.
 *
 *  - Anyone may create a task for themselves.
 *  - MD: anyone but Admins. MD Assistant: anyone but Admins and the MD.
 *  - Nobody else may assign to Admins, the MD, the Assistant or a Team Lead.
 *  - Team Lead: own team directly; another team's Member/Deputy needs approval.
 *  - Deputy: own team (not the Lead) directly; nobody outside the team.
 *  - Member: nobody but themselves.
 */
export function assignMode(actor: Actor, target: Profile): AssignMode | null {
  if (target.userId === actor.userId) return "SELF";
  if (target.orgRole === "ADMIN") return null;
  if (actor.orgRole === "MD") return "DIRECT";
  if (actor.orgRole === "MD_ASSISTANT") return target.orgRole === "MD" ? null : "DIRECT";
  if (target.orgRole === "MD" || target.orgRole === "MD_ASSISTANT") return null;
  if (target.teams.some((t) => t.role === "LEAD")) return null;

  const targetTeamIds = target.teams.map((t) => t.teamId);
  if (targetTeamIds.some((id) => actor.managedTeamIds.includes(id))) return "DIRECT";
  if (actor.leadTeamIds.length > 0 && targetTeamIds.length > 0) return "APPROVAL";
  return null;
}

export function describeAssignRule(actor: Actor) {
  if (actor.orgRole === "MD") return "You can assign tasks to anyone.";
  if (actor.orgRole === "MD_ASSISTANT") return "You can assign tasks to anyone except the MD.";
  if (actor.leadTeamIds.length > 0)
    return "You can assign to your team directly. People on other teams need their Lead or Deputy to approve.";
  if (actor.deputyTeamIds.length > 0) return "You can assign to anyone on your team except the Team Lead.";
  return "You can create tasks for yourself.";
}

// ─── Task visibility ────────────────────────────────────────────────────────

const HIDDEN_FROM_ASSIGNEE = ["AWAITING_APPROVAL", "DECLINED"] as const;

/**
 * Tasks the actor may see.
 *  - MD / Assistant: every task in the org.
 *  - Lead / Deputy: every task assigned to someone on their team(s).
 *  - Everyone: tasks assigned to them (once approved), tasks they created,
 *    and tasks they were asked to help with.
 */
export function visibleTaskWhere(actor: Actor): Prisma.TaskWhereInput {
  if (isOrgLeader(actor)) return { orgId: actor.orgId };

  const or: Prisma.TaskWhereInput[] = [
    { assigneeId: actor.userId, status: { notIn: [...HIDDEN_FROM_ASSIGNEE] } },
    { createdById: actor.userId },
    { helpRequests: { some: { helperId: actor.userId } } },
  ];
  if (actor.managedTeamIds.length > 0) {
    or.push({ assignee: { teamMemberships: { some: { teamId: { in: actor.managedTeamIds } } } } });
  }
  return { orgId: actor.orgId, OR: or };
}

/** Tasks in the actor's approval queue. */
export function approvalQueueWhere(actor: Actor): Prisma.TaskWhereInput {
  return {
    orgId: actor.orgId,
    status: "AWAITING_APPROVAL",
    assignee: { teamMemberships: { some: { teamId: { in: actor.managedTeamIds } } } },
  };
}

export async function canApproveTask(
  db: PrismaClient,
  actor: Actor,
  task: { status: string; assigneeId: string },
) {
  if (task.status !== "AWAITING_APPROVAL" || actor.managedTeamIds.length === 0) return false;
  const seat = await db.teamMembership.findFirst({
    where: { userId: task.assigneeId, teamId: { in: actor.managedTeamIds } },
    select: { id: true },
  });
  return Boolean(seat);
}

/** Leads and Deputies of the given person's teams (who can approve for them). */
export async function approversFor(db: PrismaClient, userId: string) {
  const seats = await db.teamMembership.findMany({ where: { userId }, select: { teamId: true } });
  const managers = await db.teamMembership.findMany({
    where: { teamId: { in: seats.map((s) => s.teamId) }, role: { in: ["LEAD", "DEPUTY"] } },
    select: { userId: true },
  });
  return [...new Set(managers.map((m) => m.userId))];
}

/** People in a team who carry per-person lead measure targets. */
export const TARGET_ROLES: TeamRole[] = ["MEMBER", "DEPUTY"];
