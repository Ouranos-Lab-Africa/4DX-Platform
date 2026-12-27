import type { PrismaClient } from "@/generated/prisma/client";
import { notify } from "./notify";
import { meetingParticipants, meetingPath } from "./routers/meetings";
import { MEETING_WINDOW_BEFORE_MIN, upcomingMeeting } from "./time";

/** A run that is late by up to this much still sends the reminder. */
const LATE_GRACE_MIN = 10;

function fmtWhen(at: Date, timeZone: string) {
  return new Intl.DateTimeFormat("en-GB", { weekday: "long", hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone }).format(at);
}

function isDue(at: Date, now: Date) {
  const ms = at.getTime() - now.getTime();
  return ms <= MEETING_WINDOW_BEFORE_MIN * 60000 && ms > -LATE_GRACE_MIN * 60000;
}

/** When the next reminder is due to go out. */
export async function nextReminderAt(db: PrismaClient, now = new Date()) {
  const meeting = { meetingDay: true, meetingTime: true } as const;
  const orgs = await db.organization.findMany({ select: { timezone: true, ...meeting, teams: { where: { archivedAt: null }, select: meeting } } });
  const times = orgs.flatMap((o) => [o, ...o.teams].map((m) => upcomingMeeting(m.meetingDay, m.meetingTime, o.timezone, now)?.getTime() ?? Infinity));
  // One that is on right now has been handled by the look that has just finished.
  return Math.min(Infinity, ...times.map((t) => t - MEETING_WINDOW_BEFORE_MIN * 60000).filter((t) => t > now.getTime()));
}

/**
 * Sends "your weekly meeting starts in 15 minutes" (in-app + email) to every
 * participant of each team meeting and each org's leadership meeting that is
 * about to start. Each occurrence is claimed with a conditional update first,
 * so overlapping runs never send twice. Returns what was sent.
 */
export async function sendMeetingReminders(db: PrismaClient, now = new Date()) {
  const sent: string[] = [];
  const orgs = await db.organization.findMany({
    select: {
      id: true,
      timezone: true,
      meetingDay: true,
      meetingTime: true,
      meetingLink: true,
      meetingReminderSentFor: true,
      teams: {
        where: { archivedAt: null },
        select: { id: true, name: true, meetingDay: true, meetingTime: true, meetingLink: true, meetingReminderSentFor: true },
      },
    },
  });

  for (const org of orgs) {
    const meetings = [
      { teamId: null as string | null, name: "Leadership meeting", ...org },
      ...org.teams.map((t) => ({ ...t, teamId: t.id, name: `${t.name} weekly meeting` })),
    ];

    for (const m of meetings) {
      const at = upcomingMeeting(m.meetingDay, m.meetingTime, org.timezone, now);
      if (!at || !isDue(at, now)) continue;
      if (m.meetingReminderSentFor && m.meetingReminderSentFor.getTime() === at.getTime()) continue;

      const notYetSent = { OR: [{ meetingReminderSentFor: null }, { meetingReminderSentFor: { not: at } }] };
      const claimed = m.teamId
        ? await db.team.updateMany({ where: { id: m.teamId, ...notYetSent }, data: { meetingReminderSentFor: at } })
        : await db.organization.updateMany({ where: { id: org.id, ...notYetSent }, data: { meetingReminderSentFor: at } });
      if (claimed.count === 0) continue;

      const participants = await meetingParticipants(db, org.id, m.teamId);
      if (participants.length === 0) continue;

      const minutes = Math.max(0, Math.round((at.getTime() - now.getTime()) / 60000));
      for (const guest of [false, true]) {
        const userIds = participants.filter((p) => p.guest === guest).map((p) => p.id);
        if (userIds.length === 0) continue;
        await notify(db, {
          userIds,
          type: "MEETING_SOON",
          email: true,
          payload: {
            title: minutes > 0 ? `${m.name} starts in ${minutes} minutes` : `${m.name} is starting now`,
            body: [`${fmtWhen(at, org.timezone)} (${org.timezone}).`, m.meetingLink ? `Call link: ${m.meetingLink}` : "Your lead will share the call link."].join(" "),
            link: meetingPath(m.teamId, guest),
          },
        });
      }
      sent.push(`${m.name} (${participants.length} people)`);
    }
  }
  return sent;
}
