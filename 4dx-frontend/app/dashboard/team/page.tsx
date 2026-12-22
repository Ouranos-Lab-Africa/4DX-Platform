"use client";

import { Suspense, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { trpc } from "@/lib/trpc";
import { useAction, useActiveTeam, useMe } from "@/lib/app-state";
import { useHelpPage } from "@/lib/help/tour";
import { ScheduleForm } from "@/lib/components/schedule-form";
import { TEAM_ROLE_LABEL, WEEKDAYS } from "@/lib/format";
import { Avatar, Badge, Button, Card, EmptyState, Icon, IconButton, PageHeader, PageLoading, SectionTitle, Select } from "@/lib/ui";

export default function TeamPage() {
  return (
    <Suspense fallback={<PageLoading />}>
      <Team />
    </Suspense>
  );
}

function Team() {
  useHelpPage("team");
  const { data: me } = useMe();
  const params = useSearchParams();
  const router = useRouter();
  const { teamId, choose } = useActiveTeam(me, params.get("team"));
  const { data: team, isLoading } = trpc.teams.get.useQuery({ teamId: teamId ?? "" }, { enabled: Boolean(teamId) });
  const { data: people } = trpc.people.list.useQuery(undefined, { enabled: Boolean(team?.canManage), staleTime: 60_000 });
  const [scheduling, setScheduling] = useState(false);
  const [adding, setAdding] = useState("");
  const action = useAction();
  const add = trpc.teams.addMember.useMutation({ onSuccess: () => { setAdding(""); action.onSuccess("Added to the team"); }, onError: action.onError });
  const remove = trpc.teams.removeMember.useMutation({ onSuccess: () => action.onSuccess("Removed from the team"), onError: action.onError });

  if (!me) return <PageLoading />;
  if (!teamId) return <EmptyState icon="diversity_3" title="You're not on a team yet" body="An Admin adds people to teams." />;
  if (isLoading || !team) return <PageLoading />;

  const memberIds = new Set(team.members.map((m) => m.userId));
  const candidates = (people?.people ?? []).filter((p) => !memberIds.has(p.id) && (p.orgRole === "MEMBER" || p.orgRole === "ADMIN"));
  const myRole = team.members.find((m) => m.userId === me.id)?.role;

  return (
    <div className="space-y-8">
      <PageHeader
        title={team.name}
        subtitle={team.description ?? (myRole ? `You're ${myRole === "MEMBER" ? "a member" : `the ${TEAM_ROLE_LABEL[myRole]}`} of this team` : undefined)}
        actions={
          me.teams.length > 1 && (
            <Select
              value={teamId}
              onChange={(e) => {
                choose(e.target.value);
                router.replace(`/dashboard/team?team=${e.target.value}`);
              }}
              className="w-auto min-w-44"
            >
              {me.teams.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </Select>
          )
        }
      />

      <section data-tour="team-people">
        <SectionTitle
          count={team.members.length}
          hint={team.canAssignRoles ? "Change Leads and Deputies in Admin → Teams." : "Team Lead and Deputy are chosen by an Admin."}
        >
          People
        </SectionTitle>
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
                <IconButton icon="person_remove" label="Remove from team" onClick={() => confirm(`Remove ${m.user.name} from ${team.name}?`) && remove.mutate({ teamId: team.id, userId: m.userId })} />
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
              <Button size="sm" variant="primary" disabled={!adding} loading={add.isPending} onClick={() => add.mutate({ teamId: team.id, userId: adding, role: "MEMBER" })}>
                Add
              </Button>
            </div>
          )}
        </Card>
      </section>

      <section data-tour="team-meeting">
        <SectionTitle>Weekly meeting</SectionTitle>
        <Card className="flex flex-wrap items-center gap-4 p-5">
          <Icon name="event_repeat" className="text-[28px] text-zinc-400" />
          <div className="min-w-0 flex-1">
            {team.meetingDay !== null && team.meetingTime ? (
              <>
                <p className="text-sm font-medium text-zinc-900">
                  Every {WEEKDAYS[team.meetingDay]} at {team.meetingTime}
                </p>
                {team.meetingLink ? (
                  <a href={team.meetingLink} target="_blank" rel="noreferrer" className="block truncate text-[13px] text-sky-700 hover:underline">
                    {team.meetingLink}
                  </a>
                ) : (
                  <p className="text-[13px] text-zinc-500">No call link yet</p>
                )}
              </>
            ) : (
              <p className="text-sm text-zinc-600">No meeting time set yet.</p>
            )}
          </div>
          {team.canManage && (
            <Button onClick={() => setScheduling(true)}>{team.meetingDay !== null ? "Change" : "Set meeting"}</Button>
          )}
        </Card>
      </section>

      <ScheduleForm open={scheduling} onClose={() => setScheduling(false)} teamId={team.id} current={{ day: team.meetingDay, time: team.meetingTime, link: team.meetingLink }} />
    </div>
  );
}
