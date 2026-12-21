import { z } from "zod";
import { TRPCError } from "@trpc/server";
import type { PrismaClient } from "@/generated/prisma/client";
import { router, actorProcedure } from "../trpc";
import { type Actor, canViewTeam, isOrgLeader, managesTeam } from "../access";
import { isInMeetingWindow, parseMeetingTime, upcomingMeeting } from "../time";
import { notify } from "../notify";
import { taskListInclude } from "./tasks";

/** teamId = null → the leadership meeting (MD, Assistant, all Team Leads). */
const scopeInput = z.object({ teamId: z.string().nullable() });

export async function meetingParticipants(db: PrismaClient, orgId: string, teamId: string | null) {
  if (teamId) {
    const members = await db.teamMembership.findMany({
      where: { teamId },
      select: { role: true, user: { select: { id: true, name: true } } },
      orderBy: { joinedAt: "asc" },
    });
    return members.map((m) => ({ ...m.user, role: m.role as string }));
  }
  const [leaders, leads] = await Promise.all([
    db.orgMembership.findMany({
      where: { orgId, role: { in: ["MD", "MD_ASSISTANT"] } },
      select: { role: true, user: { select: { id: true, name: true } } },
    }),
    db.teamMembership.findMany({
      where: { role: "LEAD", team: { orgId, archivedAt: null } },
      select: { user: { select: { id: true, name: true } }, team: { select: { name: true } } },
    }),
  ]);
  const people = new Map<string, { id: string; name: string; role: string }>();
  for (const l of leaders) people.set(l.user.id, { ...l.user, role: l.role });
  for (const l of leads) if (!people.has(l.user.id)) people.set(l.user.id, { ...l.user, role: `Lead · ${l.team.name}` });
  return [...people.values()];
}

function canRun(actor: Actor, teamId: string | null) {
  return teamId ? managesTeam(actor, teamId) : isOrgLeader(actor);
}

function canAttend(actor: Actor, teamId: string | null) {
  return teamId ? canViewTeam(actor, teamId) : isOrgLeader(actor) || actor.leadTeamIds.length > 0;
}

async function loadSchedule(db: PrismaClient, actor: Actor, teamId: string | null) {
  if (teamId) {
    const team = await db.team.findFirst({
      where: { id: teamId, orgId: actor.orgId },
      select: { id: true, name: true, meetingDay: true, meetingTime: true, meetingLink: true },
    });
    if (!team) throw new TRPCError({ code: "NOT_FOUND", message: "Team not found." });
    return { name: `${team.name} weekly meeting`, day: team.meetingDay, time: team.meetingTime, link: team.meetingLink };
  }
  const org = await db.organization.findUniqueOrThrow({
    where: { id: actor.orgId },
    select: { name: true, meetingDay: true, meetingTime: true, meetingLink: true },
  });
  return { name: "Leadership meeting", day: org.meetingDay, time: org.meetingTime, link: org.meetingLink };
}

export const meetingsRouter = router({
  /** Everything the Meeting page needs for one team (or leadership). */
  get: actorProcedure.input(scopeInput).query(async ({ ctx, input }) => {
    const { actor, db } = ctx;
    if (!canAttend(actor, input.teamId)) throw new TRPCError({ code: "FORBIDDEN" });

    const schedule = await loadSchedule(db, actor, input.teamId);
    const participants = await meetingParticipants(db, actor.orgId, input.teamId);
    const ids = participants.map((p) => p.id);

    const [active, history, blockedTasks, helpRequests] = await Promise.all([
      db.meeting.findFirst({
        where: { orgId: actor.orgId, teamId: input.teamId, endedAt: null },
        orderBy: { startedAt: "desc" },
        include: { startedBy: { select: { name: true } } },
      }),
      db.meeting.findMany({
        where: { orgId: actor.orgId, teamId: input.teamId, endedAt: { not: null } },
        orderBy: { startedAt: "desc" },
        take: 8,
        include: { attendees: { select: { user: { select: { id: true, name: true } } } } },
      }),
      db.task.findMany({
        where: { orgId: actor.orgId, assigneeId: { in: ids }, status: "BLOCKED" },
        include: taskListInclude,
        orderBy: { updatedAt: "desc" },
      }),
      db.helpRequest.findMany({
        where: { status: "OPEN", requesterId: { in: ids }, task: { orgId: actor.orgId } },
        include: {
          requester: { select: { id: true, name: true } },
          helper: { select: { id: true, name: true } },
          task: { select: { id: true, title: true } },
        },
        orderBy: { createdAt: "desc" },
      }),
    ]);

    const nextAt = upcomingMeeting(schedule.day, schedule.time, actor.timeZone);
    return {
      teamId: input.teamId,
      schedule: { ...schedule, nextAt, timeZone: actor.timeZone },
      participants,
      active,
      history,
      blockedTasks,
      helpRequests,
      canRun: canRun(actor, input.teamId),
    };
  }),

  /** Meetings that are on now (15 min before → 1 h after), for the banner. */
  banner: actorProcedure.query(async ({ ctx }) => {
    const { actor, db } = ctx;
    const now = new Date();
    const out: { teamId: string | null; name: string; link: string | null; startsAt: Date; live: boolean }[] = [];

    const teams = await db.team.findMany({
      where: { id: { in: actor.teams.map((t) => t.teamId) }, archivedAt: null },
      select: { id: true, name: true, meetingDay: true, meetingTime: true, meetingLink: true },
    });
    for (const t of teams) {
      const at = upcomingMeeting(t.meetingDay, t.meetingTime, actor.timeZone, now);
      if (at && isInMeetingWindow(at, now)) {
        out.push({ teamId: t.id, name: `${t.name} weekly meeting`, link: t.meetingLink, startsAt: at, live: false });
      }
    }
    if (isOrgLeader(actor) || actor.leadTeamIds.length > 0) {
      const org = await db.organization.findUniqueOrThrow({
        where: { id: actor.orgId },
        select: { meetingDay: true, meetingTime: true, meetingLink: true },
      });
      const at = upcomingMeeting(org.meetingDay, org.meetingTime, actor.timeZone, now);
      if (at && isInMeetingWindow(at, now)) {
        out.push({ teamId: null, name: "Leadership meeting", link: org.meetingLink, startsAt: at, live: false });
      }
    }

    const live = await db.meeting.findMany({
      where: {
        orgId: actor.orgId,
        endedAt: null,
        startedAt: { gte: new Date(now.getTime() - 3 * 3600000) },
        OR: [{ teamId: { in: teams.map((t) => t.id) } }, ...(isOrgLeader(actor) || actor.leadTeamIds.length ? [{ teamId: null }] : [])],
      },
      select: { teamId: true },
    });
    for (const m of live) {
      const existing = out.find((o) => o.teamId === m.teamId);
      if (existing) existing.live = true;
      else {
        const t = teams.find((x) => x.id === m.teamId);
        const org = m.teamId ? null : await db.organization.findUniqueOrThrow({ where: { id: actor.orgId }, select: { meetingLink: true } });
        out.push({
          teamId: m.teamId,
          name: t ? `${t.name} weekly meeting` : "Leadership meeting",
          link: t ? t.meetingLink : org?.meetingLink ?? null,
          startsAt: now,
          live: true,
        });
      }
    }
    return out;
  }),

  updateSchedule: actorProcedure
    .input(
      scopeInput.extend({
        day: z.number().int().min(0).max(6).nullable(),
        time: z.string().nullable(),
        link: z.string().trim().max(500).nullable(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const { actor, db } = ctx;
      if (!canRun(actor, input.teamId)) throw new TRPCError({ code: "FORBIDDEN", message: "You can't change this meeting." });
      if (input.time && !parseMeetingTime(input.time)) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "Use a time like 09:00." });
      }
      let link = input.link || null;
      if (link && !/^https?:\/\//i.test(link)) link = `https://${link}`;
      const data = { meetingDay: input.day, meetingTime: input.time || null, meetingLink: link, meetingReminderSentFor: null };
      if (input.teamId) await db.team.update({ where: { id: input.teamId }, data });
      else await db.organization.update({ where: { id: actor.orgId }, data });
      return { ok: true };
    }),

  start: actorProcedure.input(scopeInput).mutation(async ({ ctx, input }) => {
    const { actor, db } = ctx;
    if (!canRun(actor, input.teamId)) throw new TRPCError({ code: "FORBIDDEN", message: "Only whoever runs this meeting can start it." });
    const open = await db.meeting.findFirst({ where: { orgId: actor.orgId, teamId: input.teamId, endedAt: null } });
    if (open) return open;

    const meeting = await db.meeting.create({
      data: { orgId: actor.orgId, teamId: input.teamId, startedById: actor.userId },
    });
    const schedule = await loadSchedule(db, actor, input.teamId);
    const participants = await meetingParticipants(db, actor.orgId, input.teamId);
    await notify(db, {
      userIds: participants.map((p) => p.id),
      type: "MEETING_STARTED",
      excludeUserId: actor.userId,
      payload: {
        title: `${schedule.name} has started — join the call`,
        body: schedule.link ?? undefined,
        link: `/dashboard/meeting${input.teamId ? `?team=${input.teamId}` : "?scope=leadership"}`,
      },
    });
    return meeting;
  }),

  end: actorProcedure
    .input(z.object({ meetingId: z.string(), attendeeIds: z.array(z.string()), notes: z.string().trim().max(10000).optional() }))
    .mutation(async ({ ctx, input }) => {
      const { actor, db } = ctx;
      const meeting = await db.meeting.findFirst({ where: { id: input.meetingId, orgId: actor.orgId } });
      if (!meeting) throw new TRPCError({ code: "NOT_FOUND" });
      if (!canRun(actor, meeting.teamId)) throw new TRPCError({ code: "FORBIDDEN" });
      const participants = await meetingParticipants(db, actor.orgId, meeting.teamId);
      const valid = new Set(participants.map((p) => p.id));
      await db.$transaction([
        db.meetingAttendee.deleteMany({ where: { meetingId: meeting.id } }),
        db.meetingAttendee.createMany({
          data: input.attendeeIds.filter((id) => valid.has(id)).map((userId) => ({ meetingId: meeting.id, userId })),
        }),
        db.meeting.update({
          where: { id: meeting.id },
          data: { endedAt: new Date(), notes: input.notes || null },
        }),
      ]);
      return { ok: true };
    }),

  cancel: actorProcedure.input(z.object({ meetingId: z.string() })).mutation(async ({ ctx, input }) => {
    const meeting = await ctx.db.meeting.findFirst({ where: { id: input.meetingId, orgId: ctx.actor.orgId, endedAt: null } });
    if (!meeting) throw new TRPCError({ code: "NOT_FOUND" });
    if (!canRun(ctx.actor, meeting.teamId)) throw new TRPCError({ code: "FORBIDDEN" });
    await ctx.db.meeting.delete({ where: { id: meeting.id } });
    return { ok: true };
  }),
});
