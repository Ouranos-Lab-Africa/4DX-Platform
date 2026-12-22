import { z } from "zod";
import { TRPCError } from "@trpc/server";
import type { PrismaClient } from "@/generated/prisma/client";
import { router, actorProcedure } from "../trpc";
import { type Actor, canViewTeam, isOrgLeader, managesTeam } from "../access";
import { isInMeetingWindow, parseMeetingTime, upcomingMeeting } from "../time";
import { notify } from "../notify";
import { setGoalValue } from "../goalNumbers";
import { taskListInclude } from "./tasks";

/** teamId = null → the leadership meeting (MD, Assistant, all Team Leads). */
const scopeInput = z.object({ teamId: z.string().nullable() });

async function regulars(db: PrismaClient, orgId: string, teamId: string | null) {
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

/** People added to the current or next occurrence of this meeting only. */
const activeGuests = (orgId: string, teamId: string | null, now = new Date()) => ({ orgId, teamId, expiresAt: { gt: now } });

/** Everyone expected: the people who are always in this meeting, then this time's guests. */
export async function meetingParticipants(db: PrismaClient, orgId: string, teamId: string | null) {
  const [always, guests] = await Promise.all([
    regulars(db, orgId, teamId),
    db.meetingGuest.findMany({ where: activeGuests(orgId, teamId), select: { user: { select: { id: true, name: true } } }, orderBy: { createdAt: "asc" } }),
  ]);
  const ids = new Set(always.map((p) => p.id));
  return [
    ...always.map((p) => ({ ...p, guest: false })),
    ...guests.filter((g) => !ids.has(g.user.id)).map((g) => ({ ...g.user, role: "Guest", guest: true })),
  ];
}

/** Guests can't open the meeting page (it shows the team's or company's progress), so they get their own tasks page. */
export function meetingPath(teamId: string | null, guest: boolean) {
  return guest ? "/dashboard" : `/dashboard/meeting${teamId ? `?team=${teamId}` : "?scope=leadership"}`;
}

const HOUR = 3600000;
/** A guest stays for the meeting that's on or the next one, with room for it to run over. */
function guestUntil(live: boolean, nextAt: Date | null, now = new Date()) {
  if (live) return new Date(now.getTime() + 12 * HOUR);
  return nextAt ? new Date(nextAt.getTime() + 12 * HOUR) : new Date(now.getTime() + 7 * 24 * HOUR);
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
    const ids = participants.filter((p) => !p.guest).map((p) => p.id);

    const [active, history, blockedTasks, helpRequests, goalsToConfirm] = await Promise.all([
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
      db.wIG.findMany({
        where: { orgId: actor.orgId, teamId: input.teamId, status: "ACTIVE", source: "CONFIRM" },
        orderBy: { createdAt: "asc" },
        select: { id: true, title: true, unit: true, currentValue: true },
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
      goalsToConfirm,
      canRun: canRun(actor, input.teamId),
    };
  }),

  /** Meetings that are on now (15 min before → 1 h after), for the banner. */
  banner: actorProcedure.query(async ({ ctx }) => {
    const { actor, db } = ctx;
    const now = new Date();
    const out: { teamId: string | null; name: string; link: string | null; startsAt: Date; live: boolean; guest?: boolean }[] = [];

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

    // Meetings this person was added to for one time.
    const invites = await db.meetingGuest.findMany({
      where: { userId: actor.userId, orgId: actor.orgId, expiresAt: { gt: now }, OR: [{ teamId: null }, { team: { archivedAt: null } }] },
      select: {
        teamId: true,
        team: { select: { name: true, meetingDay: true, meetingTime: true, meetingLink: true } },
        org: { select: { meetingDay: true, meetingTime: true, meetingLink: true } },
      },
    });
    for (const g of invites) {
      if (out.some((o) => o.teamId === g.teamId)) continue;
      const s = g.team ?? g.org;
      const at = upcomingMeeting(s.meetingDay, s.meetingTime, actor.timeZone, now);
      const isLive = Boolean(await db.meeting.findFirst({ where: { orgId: actor.orgId, teamId: g.teamId, endedAt: null, startedAt: { gte: new Date(now.getTime() - 3 * HOUR) } }, select: { id: true } }));
      if (!isLive && !(at && isInMeetingWindow(at, now))) continue;
      out.push({ teamId: g.teamId, name: g.team ? `${g.team.name} weekly meeting` : "Leadership meeting", link: s.meetingLink, startsAt: isLive || !at ? now : at, live: isLive, guest: true });
    }
    return out;
  }),

  /** Bring one more person into the meeting that's on, or the next one. */
  addGuest: actorProcedure.input(scopeInput.extend({ userId: z.string() })).mutation(async ({ ctx, input }) => {
    const { actor, db } = ctx;
    if (!canRun(actor, input.teamId)) throw new TRPCError({ code: "FORBIDDEN", message: "Only whoever runs this meeting can add people to it." });
    const member = await db.orgMembership.findUnique({ where: { userId_orgId: { userId: input.userId, orgId: actor.orgId } } });
    if (!member) throw new TRPCError({ code: "NOT_FOUND", message: "That person isn't in this organization." });
    const participants = await meetingParticipants(db, actor.orgId, input.teamId);
    if (participants.some((p) => p.id === input.userId)) throw new TRPCError({ code: "BAD_REQUEST", message: "They're already in this meeting." });

    const schedule = await loadSchedule(db, actor, input.teamId);
    const live = Boolean(await db.meeting.findFirst({ where: { orgId: actor.orgId, teamId: input.teamId, endedAt: null }, select: { id: true } }));
    const nextAt = upcomingMeeting(schedule.day, schedule.time, actor.timeZone);
    await db.meetingGuest.create({
      data: { orgId: actor.orgId, teamId: input.teamId, userId: input.userId, addedById: actor.userId, expiresAt: guestUntil(live, nextAt) },
    });
    const by = await db.user.findUniqueOrThrow({ where: { id: actor.userId }, select: { name: true } });
    const when = nextAt && new Intl.DateTimeFormat("en-GB", { weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: actor.timeZone }).format(nextAt);
    await notify(db, {
      userIds: [input.userId],
      type: "MEETING_INVITE",
      email: true,
      payload: {
        title: live ? `${by.name} wants you in the ${schedule.name} now` : `${by.name} added you to the ${schedule.name}`,
        body: [!live && when && `${when}.`, schedule.link ? `Call link: ${schedule.link}` : "They'll share the call link with you."].filter(Boolean).join(" "),
        link: meetingPath(input.teamId, true),
      },
    });
    return { ok: true };
  }),

  removeGuest: actorProcedure.input(scopeInput.extend({ userId: z.string() })).mutation(async ({ ctx, input }) => {
    const { actor, db } = ctx;
    if (!canRun(actor, input.teamId)) throw new TRPCError({ code: "FORBIDDEN" });
    await db.meetingGuest.deleteMany({ where: { orgId: actor.orgId, teamId: input.teamId, userId: input.userId } });
    return { ok: true };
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
      // Guests were added for the next meeting, so they move with it.
      await db.meetingGuest.updateMany({
        where: activeGuests(actor.orgId, input.teamId),
        data: { expiresAt: guestUntil(false, upcomingMeeting(input.day, input.time, actor.timeZone)) },
      });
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
    for (const guest of [false, true]) {
      const userIds = participants.filter((p) => p.guest === guest).map((p) => p.id);
      if (userIds.length === 0) continue;
      await notify(db, {
        userIds,
        type: "MEETING_STARTED",
        excludeUserId: actor.userId,
        payload: {
          title: `${schedule.name} has started — join the call`,
          body: schedule.link ?? undefined,
          link: meetingPath(input.teamId, guest),
        },
      });
    }
    return meeting;
  }),

  end: actorProcedure
    .input(z.object({ meetingId: z.string(), attendeeIds: z.array(z.string()), notes: z.string().trim().max(10000).optional(), goalValues: z.array(z.object({ id: z.string(), value: z.number() })).max(10).optional() }))
    .mutation(async ({ ctx, input }) => {
      const { actor, db } = ctx;
      const meeting = await db.meeting.findFirst({ where: { id: input.meetingId, orgId: actor.orgId } });
      if (!meeting) throw new TRPCError({ code: "NOT_FOUND" });
      if (!canRun(actor, meeting.teamId)) throw new TRPCError({ code: "FORBIDDEN" });
      // Whoever runs a meeting manages its goals, so ending it settles the numbers too.
      const goals = await db.wIG.findMany({ where: { orgId: actor.orgId, teamId: meeting.teamId, status: "ACTIVE", source: "CONFIRM" }, select: { id: true } });
      for (const g of input.goalValues ?? []) if (goals.some((x) => x.id === g.id)) await setGoalValue(db, g.id, g.value, actor.userId);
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
        db.meetingGuest.deleteMany({ where: { orgId: actor.orgId, teamId: meeting.teamId } }),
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
