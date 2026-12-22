"use client";

import { Suspense, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { replaceQuery } from "@/lib/url";
import { trpc } from "@/lib/trpc";
import { useAction, useActiveTeam, useMe, useTaskUi } from "@/lib/app-state";
import { useHelpPage } from "@/lib/help/tour";
import { OrgBoardView, TeamBoardView } from "@/lib/components/boards";
import { ScheduleForm } from "@/lib/components/schedule-form";
import { TaskList } from "@/lib/components/tasks";
import { fmtDate, fmtDateTime, fmtTime, timeAgo, WEEKDAYS } from "@/lib/format";
import type { RouterOutputs, TaskItem } from "@/lib/types";
import { Avatar, Badge, Button, Card, EmptyState, Icon, Modal, PageHeader, PageLoading, SectionTitle, Select, Textarea } from "@/lib/ui";

type MeetingData = RouterOutputs["meetings"]["get"];

export default function MeetingPage() {
  return (
    <Suspense fallback={<PageLoading />}>
      <Meeting />
    </Suspense>
  );
}

function Meeting() {
  useHelpPage("meeting");
  const { data: me } = useMe();
  const params = useSearchParams();
  const { teamId: activeTeam, choose } = useActiveTeam(me, params.get("team"));
  const canLeadership = Boolean(me && (me.isOrgLeader || me.leadsATeam));
  const leadership = params.get("scope") === "leadership" || (me?.isOrgLeader && me.teams.length === 0 && !params.get("team"));
  const teamId = leadership && canLeadership ? null : activeTeam;

  const { data, isLoading, error } = trpc.meetings.get.useQuery({ teamId }, { enabled: Boolean(me) && (teamId !== null || canLeadership), refetchInterval: 20_000 });

  if (!me) return <PageLoading />;
  if (teamId === null && !canLeadership) {
    return <EmptyState icon="groups" title="You're not on a team yet" body="Your team's weekly meeting shows up here once you're added." />;
  }

  const scopeValue = teamId ?? "leadership";
  const options = [...(canLeadership ? [{ id: "leadership", name: "Leadership meeting" }] : []), ...me.teams.map((t) => ({ id: t.id, name: `${t.name} weekly meeting` }))];

  return (
    <div>
      <PageHeader
        tour="meeting-header"
        title={data?.schedule.name ?? "Weekly meeting"}
        subtitle={data ? <ScheduleLine data={data} /> : null}
        actions={
          <>
            {options.length > 1 && (
              <Select
                value={scopeValue}
                onChange={(e) => {
                  const v = e.target.value;
                  if (v === "leadership") replaceQuery("/dashboard/meeting?scope=leadership");
                  else {
                    choose(v);
                    replaceQuery(`/dashboard/meeting?team=${v}`);
                  }
                }}
                className="w-auto min-w-52"
              >
                {options.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.name}
                  </option>
                ))}
              </Select>
            )}
            {data?.schedule.link && (
              <a href={data.schedule.link} target="_blank" rel="noreferrer" className="inline-flex h-10 items-center gap-2 rounded-lg bg-emerald-700 px-4 text-sm font-medium text-white hover:bg-emerald-600">
                <Icon name="videocam" className="text-[19px]" />
                Join call
              </a>
            )}
          </>
        }
      />
      {isLoading && <PageLoading />}
      {error && <EmptyState icon="lock" title="You can't open this meeting" body={error.message} />}
      {data && <MeetingBody data={data} />}
    </div>
  );
}

function ScheduleLine({ data }: { data: MeetingData }) {
  const s = data.schedule;
  if (s.day === null || !s.time) return <>No time set yet</>;
  return (
    <>
      Every {WEEKDAYS[s.day]} at {s.time} ({s.timeZone}) · {data.participants.length} people
      {s.nextAt && !data.active && <> · next: {fmtDateTime(s.nextAt, s.timeZone)}</>}
    </>
  );
}

function MeetingBody({ data }: { data: MeetingData }) {
  const [editing, setEditing] = useState(false);
  const [ending, setEnding] = useState(false);
  const router = useRouter();
  const action = useAction();
  const start = trpc.meetings.start.useMutation({ onSuccess: () => action.onSuccess("Meeting started — everyone's been told to join"), onError: action.onError });
  const cancel = trpc.meetings.cancel.useMutation({ onSuccess: () => action.onSuccess("Meeting cancelled"), onError: action.onError });
  const noSchedule = data.schedule.day === null || !data.schedule.time;

  return (
    <div className="space-y-6">
      {noSchedule && data.canRun && (
        <Card className="flex flex-wrap items-center gap-4 border-amber-200 bg-amber-50/60 p-5">
          <Icon name="event" className="text-[28px] text-amber-700" />
          <div className="flex-1">
            <p className="text-sm font-semibold text-zinc-900">Set your weekly meeting</p>
            <p className="text-[13px] text-zinc-600">Pick a day, time and call link. The app reminds everyone and shows a Join call button when it's time.</p>
          </div>
          <Button variant="primary" onClick={() => setEditing(true)}>
            Set it up
          </Button>
        </Card>
      )}

      {data.active ? (
        <Card data-tour="meeting-live" className="flex flex-wrap items-center gap-3 border-emerald-200 bg-emerald-50/60 p-4">
          <span className="relative flex h-3 w-3">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
            <span className="relative inline-flex h-3 w-3 rounded-full bg-emerald-500" />
          </span>
          <p className="flex-1 text-sm text-zinc-800">
            <span className="font-semibold">Meeting in progress</span> · started {fmtTime(data.active.startedAt)} by {data.active.startedBy.name}
          </p>
          {data.canRun && (
            <>
              <Button size="sm" variant="ghost" onClick={() => confirm("Cancel this meeting without saving it?") && cancel.mutate({ meetingId: data.active!.id })}>
                Cancel
              </Button>
              <Button size="sm" variant="primary" onClick={() => setEnding(true)}>
                End meeting
              </Button>
            </>
          )}
        </Card>
      ) : (
        data.canRun && (
          <Card data-tour="meeting-start" className="flex flex-wrap items-center gap-4 p-5">
            <div className="min-w-48 flex-1">
              <p className="text-sm font-semibold text-zinc-900">Ready when the team is on the call</p>
              <p className="text-[13px] text-zinc-600">Start the meeting and share this screen. Go through the three steps below, together.</p>
            </div>
            <Button variant="secondary" icon="schedule" onClick={() => setEditing(true)}>
              Schedule
            </Button>
            <Button variant="primary" icon="play_arrow" loading={start.isPending} onClick={() => start.mutate({ teamId: data.teamId })}>
              Start meeting
            </Button>
          </Card>
        )
      )}

      <Step n={1} title="Review the scoreboard" hint="Are we winning? Look at the goal, then each lead measure and each person.">
        {data.teamId ? <TeamBoardView teamId={data.teamId} weeksAgo={0} compact /> : <OrgBoardView compact onOpenTeam={(id) => router.push(`/dashboard/scoreboard?team=${id}`)} />}
      </Step>

      <Step n={2} title="Clear the path" hint="Who's stuck? Sort blockers now, on the call, while everyone's here.">
        {data.blockedTasks.length === 0 && data.helpRequests.length === 0 ? (
          <Card>
            <EmptyState icon="check_circle" title="Nobody is blocked" compact />
          </Card>
        ) : (
          <div className="space-y-3">
            {data.blockedTasks.length > 0 && (
              <Card>
                <TaskList tasks={data.blockedTasks} showAssignee />
              </Card>
            )}
            {data.helpRequests.length > 0 && (
              <Card className="divide-y divide-zinc-100">
                {data.helpRequests.map((h) => (
                  <div key={h.id} className="px-4 py-3 text-sm">
                    <p className="text-zinc-700">
                      <span className="font-medium text-zinc-900">{h.requester.name}</span> asked <span className="font-medium text-zinc-900">{h.helper.name}</span> for help on “{h.task.title}” · {timeAgo(h.createdAt)}
                    </p>
                    <p className="mt-0.5 text-[13px] text-zinc-600">“{h.message}”</p>
                  </div>
                ))}
              </Card>
            )}
          </div>
        )}
      </Step>

      <Step n={3} title="Commit to this week" hint="Each person says what they'll do. Capture it as tasks, linked to lead measures.">
        <Commitments data={data} />
      </Step>

      <section data-tour="past-meetings">
        <SectionTitle>Past meetings</SectionTitle>
        {data.history.length === 0 ? (
          <Card>
            <EmptyState icon="history" title="No meetings yet" body="Finished meetings are listed here with who attended." compact />
          </Card>
        ) : (
          <Card className="divide-y divide-zinc-100">
            {data.history.map((m) => (
              <details key={m.id} className="group px-4 py-3">
                <summary className="flex cursor-pointer list-none items-center gap-3">
                  <Icon name="event_available" className="text-[20px] text-zinc-400" />
                  <span className="flex-1 text-sm font-medium text-zinc-900">{fmtDate(m.startedAt, { weekday: "long", day: "numeric", month: "short" })}</span>
                  <Badge>{m.attendees.length}/{data.participants.length} attended</Badge>
                  <Icon name="expand_more" className="text-[18px] text-zinc-400 group-open:rotate-180" />
                </summary>
                <div className="mt-2 pl-8 text-[13px] text-zinc-600">
                  <p>{m.attendees.map((a) => a.user.name).join(", ") || "No attendance recorded"}</p>
                  {m.notes && <p className="mt-1 whitespace-pre-wrap text-zinc-800">{m.notes}</p>}
                </div>
              </details>
            ))}
          </Card>
        )}
      </section>

      <ScheduleForm open={editing} onClose={() => setEditing(false)} teamId={data.teamId} current={{ ...data.schedule, timeZone: data.schedule.timeZone }} />
      {data.active && <EndMeeting open={ending} onClose={() => setEnding(false)} data={data} />}
    </div>
  );
}

function Step({ n, title, hint, children }: { n: number; title: string; hint: string; children: React.ReactNode }) {
  return (
    <section data-tour={`step-${n}`}>
      <div className="mb-3 flex items-start gap-3">
        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-zinc-900 text-[13px] font-semibold text-white">{n}</span>
        <div>
          <h2 className="text-base font-semibold text-zinc-900">{title}</h2>
          <p className="text-[13px] text-zinc-500">{hint}</p>
        </div>
      </div>
      {children}
    </section>
  );
}

function Commitments({ data }: { data: MeetingData }) {
  const { data: me } = useMe();
  const openNewTask = useTaskUi((s) => s.openNewTask);
  const view = data.canRun ? (data.teamId ? "team" : "all") : "mine";
  const { data: tasks } = trpc.tasks.list.useQuery({ view, teamId: data.teamId ?? undefined });
  const byPerson = useMemo(() => {
    const map = new Map<string, TaskItem[]>();
    for (const t of tasks ?? []) {
      if (!map.has(t.assigneeId)) map.set(t.assigneeId, []);
      map.get(t.assigneeId)!.push(t);
    }
    return map;
  }, [tasks]);

  const people = data.canRun ? data.participants : data.participants.filter((p) => p.id === me?.id);
  const { data: peopleList } = trpc.people.list.useQuery(undefined, { staleTime: 60_000 });
  const canAssign = (id: string) => peopleList?.people.find((p) => p.id === id)?.assign;

  return (
    <div className="grid gap-3 md:grid-cols-2">
      {people.map((p) => {
        const list = byPerson.get(p.id) ?? [];
        const mode = canAssign(p.id);
        return (
          <Card key={p.id}>
            <div className="flex items-center gap-2.5 border-b border-zinc-100 px-4 py-3">
              <Avatar name={p.name} />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium text-zinc-900">{p.id === me?.id ? `${p.name} (you)` : p.name}</p>
                <p className="text-xs text-zinc-500">{list.length} open</p>
              </div>
              {mode && mode !== "APPROVAL" && (
                <Button size="sm" variant="secondary" icon="add" onClick={() => openNewTask({ assigneeId: p.id })}>
                  Task
                </Button>
              )}
            </div>
            <div className="max-h-72 overflow-y-auto">
              <TaskList tasks={list} empty={<p className="px-4 py-4 text-[13px] text-zinc-500">No open tasks. What will they do this week?</p>} />
            </div>
          </Card>
        );
      })}
      {!data.canRun && <p className="text-[13px] text-zinc-500 md:col-span-2">Your Lead or Deputy captures everyone's commitments during the call. Add your own with “New task”.</p>}
    </div>
  );
}

function EndMeeting({ open, onClose, data }: { open: boolean; onClose: () => void; data: MeetingData }) {
  const [present, setPresent] = useState<Set<string>>(() => new Set(data.participants.map((p) => p.id)));
  const [notes, setNotes] = useState("");
  const action = useAction();
  const end = trpc.meetings.end.useMutation({
    onSuccess: () => {
      action.onSuccess("Meeting saved");
      onClose();
    },
    onError: action.onError,
  });
  const toggle = (id: string) =>
    setPresent((s) => {
      const next = new Set(s);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="End meeting"
      footer={
        <>
          <Button onClick={onClose}>Back</Button>
          <Button variant="primary" loading={end.isPending} onClick={() => end.mutate({ meetingId: data.active!.id, attendeeIds: [...present], notes: notes.trim() || undefined })}>
            Save & end
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <div>
          <p className="mb-2 text-[13px] font-medium text-zinc-800">Who was on the call?</p>
          <div className="space-y-1">
            {data.participants.map((p) => (
              <label key={p.id} className="flex cursor-pointer items-center gap-3 rounded-lg px-2 py-1.5 hover:bg-zinc-50">
                <input type="checkbox" checked={present.has(p.id)} onChange={() => toggle(p.id)} className="h-4 w-4 accent-zinc-900" />
                <Avatar name={p.name} size="sm" />
                <span className="text-sm text-zinc-800">{p.name}</span>
              </label>
            ))}
          </div>
        </div>
        <div>
          <p className="mb-1.5 text-[13px] font-medium text-zinc-800">Notes (optional)</p>
          <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={3} placeholder="Decisions, follow-ups" />
        </div>
      </div>
    </Modal>
  );
}
