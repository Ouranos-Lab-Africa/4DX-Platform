"use client";

import { Suspense, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { replaceQuery } from "@/lib/url";
import { trpc } from "@/lib/trpc";
import { useAction, useActiveTeam, useMe, useSeen } from "@/lib/app-state";
import { NoTeam } from "@/lib/components/no-team";
import { useHelpPage } from "@/lib/help/tour";
import { MeetingGuests } from "@/lib/components/meeting-guests";
import { ScheduleForm } from "@/lib/components/schedule-form";
import { fmtDate, fmtDateTime, TEAM_ROLE_LABEL, WEEKDAYS } from "@/lib/format";
import type { RouterOutputs } from "@/lib/types";
import { TeamTabs } from "@/lib/components/people";
import { ask, Avatar, Badge, Button, Card, cn, EmptyState, Icon, IconButton, PageHeader, PageLoading, SectionTitle, Select } from "@/lib/ui";

export default function TeamPage() {
  return (
    <Suspense fallback={<PageLoading />}>
      <Team />
    </Suspense>
  );
}

type MeetingData = RouterOutputs["meetings"]["get"];

function Team() {
  useHelpPage("team");
  const { data: me } = useMe();
  const params = useSearchParams();
  const wanted = params.get("team");
  const { teamId: active, choose } = useActiveTeam(me, wanted === "leadership" ? null : wanted);
  const leadership = Boolean(me && (me.isOrgLeader || me.leadsATeam));
  const { data: org } = trpc.scoreboard.org.useQuery({ weeksAgo: 0 }, { enabled: Boolean(me?.isOrgLeader), staleTime: 60_000 });

  if (!me) return <PageLoading />;
  const scope = leadership && (wanted === "leadership" || !active) ? "leadership" : active;
  if (!scope) return <NoTeam body="An Admin adds people to teams." />;

  const teams = me.isOrgLeader ? (org?.teams ?? []) : me.teams;
  const options = [...(leadership ? [{ id: "leadership", name: "Leadership" }] : []), ...teams.map((t) => ({ id: t.id, name: t.name }))];
  const picker = (
    <>
    <TeamTabs on="team" />
    {options.length > 1 && (
    <Select
      aria-label="Which team"
      value={scope}
      onChange={(e) => {
        if (me.teams.some((t) => t.id === e.target.value)) choose(e.target.value);
        replaceQuery(`/dashboard/team?team=${e.target.value}`);
      }}
      className="w-auto min-w-44"
    >
      {options.map((t) => (
        <option key={t.id} value={t.id}>
          {t.name}
        </option>
      ))}
    </Select>
    )}
    </>
  );
  return scope === "leadership" ? <Leadership picker={picker} /> : <OneTeam key={scope} teamId={scope} picker={picker} attends={me.teams.some((t) => t.id === scope)} />;
}

function Leadership({ picker }: { picker: React.ReactNode }) {
  const { data: me } = useMe();
  const { data } = trpc.meetings.get.useQuery({ teamId: null });
  if (!data) return <PageLoading />;
  const people = data.participants.filter((p) => !p.guest);
  return (
    <div className="space-y-8">
      <PageHeader title="Leadership" subtitle="The MD, the MD Assistant and every Team Lead" actions={picker} />
      <MeetingCard teamId={null} schedule={data.schedule} canManage={data.canRun} meeting={data} />
      <section data-tour="team-people">
        <SectionTitle count={people.length}>People</SectionTitle>
        <Card className="divide-y divide-zinc-100">
          {people.map((p) => (
            <div key={p.id} className="flex items-center gap-3 px-4 py-3">
              <Avatar name={p.name} />
              <p className="text-sm font-medium text-zinc-900">
                {p.name}
                {p.id === me?.id && <span className="font-normal text-zinc-500"> (you)</span>}
              </p>
            </div>
          ))}
        </Card>
      </section>
    </div>
  );
}

function OneTeam({ teamId, picker, attends }: { teamId: string; picker: React.ReactNode; attends: boolean }) {
  const { data: me } = useMe();
  const { data: team, isLoading, error } = trpc.teams.get.useQuery({ teamId });
  useSeen(team ? `/dashboard/team?team=${teamId}` : null);
  const { data: meeting } = trpc.meetings.get.useQuery({ teamId }, { enabled: attends });
  const { data: people } = trpc.people.list.useQuery(undefined, { enabled: Boolean(team?.canManage), staleTime: 60_000 });
  const [adding, setAdding] = useState("");
  const action = useAction();
  const add = trpc.teams.addMember.useMutation({ onSuccess: () => { setAdding(""); action.onSuccess("Added to the team"); }, onError: action.onError });
  const remove = trpc.teams.removeMember.useMutation({ onSuccess: () => action.onSuccess("Removed from the team"), onError: action.onError });

  if (error) return <EmptyState icon="lock" title="You can't open this team" body={error.message} />;
  if (isLoading || !team || !me) return <PageLoading />;
  const memberIds = new Set(team.members.map((m) => m.userId));
  const candidates = (people?.people ?? []).filter((p) => !memberIds.has(p.id) && (p.orgRole === "MEMBER" || p.orgRole === "ADMIN"));

  return (
    <div className="space-y-8">
      <PageHeader title={team.name} subtitle={team.description} actions={picker} />

      <MeetingCard teamId={team.id} schedule={{ day: team.meetingDay, time: team.meetingTime, link: team.meetingLink, nextAt: meeting?.schedule.nextAt, timeZone: meeting?.schedule.timeZone }} canManage={team.canManage} meeting={meeting} />

      <section data-tour="team-people">
        <SectionTitle count={team.members.length}>People</SectionTitle>
        <Card className="divide-y divide-zinc-100">
          {team.members.map((m) => (
            <div key={m.id} className="flex items-center gap-3 px-4 py-3">
              <Avatar name={m.user.name} />
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium text-zinc-900">
                  {m.user.name}
                  {m.userId === me.id && <span className="font-normal text-zinc-400"> (you)</span>}
                </p>
                <p className="truncate text-xs text-zinc-500">{m.user.email}</p>
              </div>
              {m.role !== "MEMBER" && <Badge tone={m.role === "LEAD" ? "dark" : "neutral"}>{TEAM_ROLE_LABEL[m.role]}</Badge>}
              {team.canManage && m.role === "MEMBER" && m.userId !== me.id && (
                <IconButton icon="person_remove" label="Remove from team" onClick={async () => (await ask({ title: `Remove ${m.user.name} from ${team.name}?`, body: "They keep their account and their tasks.", yes: "Remove", danger: true })) && remove.mutate({ teamId: team.id, userId: m.userId })} />
              )}
            </div>
          ))}
          {team.canManage && (
            <div data-tour="team-add" className="flex flex-wrap items-center gap-2 px-4 py-3">
              <Icon name="person_add" className="text-[20px] text-zinc-400" />
              <Select value={adding} onChange={(e) => setAdding(e.target.value)} className="h-9 w-auto min-w-56 flex-1">
                <option value="">{candidates.length ? "Add someone to the team…" : "Everyone is already on this team"}</option>
                {candidates.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} — {p.email}
                  </option>
                ))}
              </Select>
              <Button size="sm" variant="primary" why={!adding && (candidates.length ? "Pick a person from the list first." : "Everyone is already on this team.")} loading={add.isPending} onClick={() => add.mutate({ teamId: team.id, userId: adding, role: "MEMBER" })}>
                Add
              </Button>
            </div>
          )}
        </Card>
      </section>

    </div>
  );
}

type Schedule = { day: number | null; time: string | null; link: string | null; nextAt?: Date | null; timeZone?: string };

function MeetingCard({ teamId, schedule, canManage, meeting }: { teamId: string | null; schedule: Schedule; canManage: boolean; meeting?: MeetingData }) {
  const [scheduling, setScheduling] = useState(false);
  const [showPast, setShowPast] = useState(false);
  const isSet = schedule.day !== null && Boolean(schedule.time);
  const href = teamId ? `/dashboard/meeting?team=${teamId}` : "/dashboard/meeting?scope=leadership";
  return (
    <section data-tour="team-meeting">
      <SectionTitle>Weekly meeting</SectionTitle>
      <Card>
        <div className="flex flex-wrap items-center gap-3 p-5">
          <div className="min-w-52 flex-1">
            <p className="text-sm font-semibold text-zinc-900">
              {meeting?.active ? "Happening now" : isSet ? `Every ${WEEKDAYS[schedule.day!]} at ${schedule.time}` : "No time chosen yet"}
            </p>
            <p className="text-[13px] text-zinc-500">
              {isSet
                ? [schedule.nextAt && !meeting?.active && `Next: ${fmtDateTime(schedule.nextAt, schedule.timeZone)}`, !schedule.link && "no call link yet"].filter(Boolean).join(" · ") || "Go through it together on the call."
                : canManage
                  ? "Pick a day, a time and a call link. Everyone sees a Join button when it's on."
                  : "Your Team Lead or Deputy chooses it."}
            </p>
          </div>
          {canManage && (
            <Button variant={isSet ? "ghost" : "primary"} onClick={() => setScheduling(true)}>
              {isSet ? "Change time" : "Choose a time"}
            </Button>
          )}
          {schedule.link && (
            <a href={schedule.link} target="_blank" rel="noreferrer" className="inline-flex h-10 items-center gap-2 rounded-lg border border-zinc-300 bg-white px-4 text-sm font-medium text-zinc-800 hover:bg-zinc-50">
              <Icon name="videocam" className="text-[19px]" />
              Join call
            </a>
          )}
          {meeting && (
            <Link href={href} className={cn("inline-flex h-10 items-center rounded-lg px-4 text-sm font-medium", isSet ? "bg-zinc-900 text-white hover:bg-zinc-700" : "border border-zinc-300 text-zinc-800 hover:bg-zinc-50")}>
              Open meeting
            </Link>
          )}
        </div>
        {meeting && (meeting.canRun || meeting.participants.some((p) => p.guest)) && (
          <div className="border-t border-zinc-100 px-5 py-2.5">
            <MeetingGuests meeting={meeting} />
          </div>
        )}
        {meeting && meeting.history.length > 0 && (
          <div className="border-t border-zinc-100 px-5 py-2" data-tour="past-meetings">
            <button aria-expanded={showPast} onClick={() => setShowPast((s) => !s)} className="flex w-full items-center justify-between py-1.5 text-[13px] font-medium text-zinc-600 hover:text-zinc-900">
              Past meetings ({meeting.history.length})
              <Icon name="expand_more" className={cn("text-[18px]", showPast && "rotate-180")} />
            </button>
            {showPast &&
              meeting.history.map((m) => (
                <div key={m.id} className="border-t border-zinc-100 py-2.5 text-[13px] text-zinc-600">
                  <p className="font-medium text-zinc-900">
                    {fmtDate(m.startedAt, { weekday: "long", day: "numeric", month: "short" })}{" "}
                    <span className="font-normal text-zinc-500">
                      {m.attendees.length} came
                    </span>
                  </p>
                  <p>{m.attendees.map((a) => a.user.name).join(", ") || "Nobody was marked present"}</p>
                  {m.notes && <p className="mt-1 whitespace-pre-wrap text-zinc-800">{m.notes}</p>}
                </div>
              ))}
          </div>
        )}
      </Card>
      <ScheduleForm open={scheduling} onClose={() => setScheduling(false)} teamId={teamId} current={{ day: schedule.day, time: schedule.time, link: schedule.link }} />
    </section>
  );
}
