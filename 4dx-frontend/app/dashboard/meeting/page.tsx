"use client";

import { Suspense, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { replaceQuery } from "@/lib/url";
import { trpc } from "@/lib/trpc";
import { useAction, useActiveTeam, useMe, useSeen, useTaskUi } from "@/lib/app-state";
import { NoTeam } from "@/lib/components/no-team";
import { useHelpPage } from "@/lib/help/tour";
import { OrgBoardView, TeamBoardView } from "@/lib/components/boards";
import { MeetingGuests } from "@/lib/components/meeting-guests";
import { TaskList } from "@/lib/components/tasks";
import { fmtTime, isTightUnit, timeAgo } from "@/lib/format";
import type { RouterOutputs, TaskItem } from "@/lib/types";
import { ask, Avatar, Button, Card, cn, EmptyState, Icon, Input, Modal, PageHeader, PageLoading, Select, Switch, Textarea } from "@/lib/ui";
import { Glide } from "@/lib/motion";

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
    return <NoTeam body="Your team's weekly meeting shows up here once you're added." />;
  }

  const scopeValue = teamId ?? "leadership";
  const options = [...(canLeadership ? [{ id: "leadership", name: "Leadership meeting" }] : []), ...me.teams.map((t) => ({ id: t.id, name: `${t.name} weekly meeting` }))];

  return (
    <div>
      <Link href={teamId ? `/dashboard/team?team=${teamId}` : "/dashboard/team?team=leadership"} className="mb-2 inline-flex items-center gap-1 text-[13px] font-medium text-zinc-500 hover:text-zinc-900">
        <Icon name="arrow_back" className="text-[16px]" />
        Team
      </Link>
      <PageHeader
        tour="meeting-header"
        title={data?.schedule.name ?? "Weekly meeting"}
        actions={
          <>
            {options.length > 1 && (
              <Select
                aria-label="Which meeting"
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
              <a href={data.schedule.link} target="_blank" rel="noreferrer" className="inline-flex h-10 items-center gap-2 rounded-lg border border-zinc-300 bg-white px-4 text-sm font-medium text-zinc-800 hover:bg-zinc-50">
                <Icon name="videocam" className="text-[19px]" />
                Join call
              </a>
            )}
            {data && <RunButtons data={data} />}
          </>
        }
      />
      {isLoading && <PageLoading />}
      {error && <EmptyState icon="lock" title="You can't open this meeting" body={error.message} />}
      {data && <MeetingBody key={scopeValue} data={data} />}
    </div>
  );
}

function RunButtons({ data }: { data: MeetingData }) {
  const [ending, setEnding] = useState(false);
  const action = useAction();
  const start = trpc.meetings.start.useMutation({ onSuccess: () => action.onSuccess("Meeting started. Everyone's been told to join"), onError: action.onError });
  const cancel = trpc.meetings.cancel.useMutation({ onSuccess: () => action.onSuccess("Meeting cancelled"), onError: action.onError });
  if (!data.canRun) return null;
  if (!data.active)
    return (
      <Button variant="primary" icon="play_arrow" data-tour="meeting-start" loading={start.isPending} onClick={() => start.mutate({ teamId: data.teamId })}>
        Start meeting
      </Button>
    );
  return (
    <span className="flex gap-2" data-tour="meeting-start">
      <Button variant="ghost" onClick={async () => (await ask({ title: "Cancel this meeting?", body: "Who came and your notes won't be saved.", yes: "Cancel meeting", no: "Keep going", hold: true, danger: true })) && cancel.mutate({ meetingId: data.active!.id })}>
        Cancel meeting
      </Button>
      <Button variant="primary" onClick={() => setEnding(true)}>
        End meeting
      </Button>
      <EndMeeting open={ending} onClose={() => setEnding(false)} data={data} />
    </span>
  );
}

const STEPS = [
  { title: "How are we doing?", hint: "Look at the goal and the week's targets together. About 5 minutes." },
  { title: "Who's stuck?", hint: "Sort these out now, while everyone is on the call." },
  { title: "What will we each do?", hint: "Each person names one or two things for this week. Add them as tasks." },
];

function MeetingBody({ data }: { data: MeetingData }) {
  const [step, setStep] = useState(0);
  const router = useRouter();
  const stuck = data.blockedTasks.length;
  useSeen(data.teamId ? `/dashboard/meeting?team=${data.teamId}` : "/dashboard/meeting?scope=leadership");

  return (
    <div>
      {data.active && (
        <p className="mb-4 flex items-center gap-2 text-sm text-emerald-800">
          <Icon name="radio_button_checked" className="text-[18px] text-emerald-600" />
          Meeting in progress, started {fmtTime(data.active.startedAt)} by {data.active.startedBy.name}
        </p>
      )}
      <div className="mb-4 empty:hidden">
        <MeetingGuests meeting={data} />
      </div>
      <div className="relative isolate mb-5 grid grid-cols-3 gap-2" data-tour="meeting-steps">
        <Glide on={String(step)} className="-z-10 rounded-xl border border-zinc-900 bg-white" />
        {STEPS.map((s, i) => (
          <button
            key={s.title}
            aria-current={i === step ? "step" : undefined}
            data-on={i === step || undefined}
            onClick={() => setStep(i)}
            className={cn("rounded-xl border px-3 py-3 text-left text-sm font-medium sm:px-4", i === step ? "border-transparent text-zinc-900" : "border-zinc-200 text-zinc-500 hover:border-zinc-400")}
          >
            <span className="mr-1.5 text-zinc-500">{i + 1}.</span>
            {s.title}
            {i === 1 && stuck > 0 && <span className="ml-1.5 text-red-700">{stuck}</span>}
          </button>
        ))}
      </div>
      <p className="mb-4 text-sm text-zinc-600">{STEPS[step].hint}</p>

      {step === 0 && (data.teamId ? <TeamBoardView teamId={data.teamId} weeksAgo={0} compact /> : <OrgBoardView compact onOpenTeam={(id) => router.push(`/dashboard/scoreboard?team=${id}`)} />)}
      {step === 1 && <Stuck data={data} />}
      {step === 2 && <Commitments data={data} />}

      <div className="mt-6 flex justify-between">
        {step > 0 ? (
          <Button icon="arrow_back" onClick={() => setStep(step - 1)}>
            Back
          </Button>
        ) : (
          <span />
        )}
        {step < 2 && (
          <Button variant="primary" onClick={() => setStep(step + 1)}>
            Next: {STEPS[step + 1].title}
          </Button>
        )}
      </div>
    </div>
  );
}

function Stuck({ data }: { data: MeetingData }) {
  const listed = new Set(data.blockedTasks.map((t) => t.id));
  const messages = data.helpRequests;
  const others = messages.filter((h) => !listed.has(h.task.id));
  if (data.blockedTasks.length === 0 && others.length === 0)
    return (
      <Card>
        <EmptyState icon="check_circle" title="Nobody is stuck" body="When someone says they're stuck, sort it out together here." compact />
      </Card>
    );
  return (
    <div className="space-y-3">
      {data.blockedTasks.map((t) => (
        <Card key={t.id}>
          <TaskList tasks={[t]} showAssignee />
          {messages.filter((h) => h.task.id === t.id).map((h) => <Ask key={h.id} h={h} />)}
        </Card>
      ))}
      {others.length > 0 && <Card className="py-2">{others.map((h) => <Ask key={h.id} h={h} withTask />)}</Card>}
    </div>
  );
}

function Ask({ h, withTask }: { h: MeetingData["helpRequests"][number]; withTask?: boolean }) {
  return (
    <p className="px-4 pb-3 pt-2.5 text-[13px] text-zinc-600 sm:pl-[3.25rem]">
      <span className="font-medium text-zinc-900">{h.requester.name}</span> asked <span className="font-medium text-zinc-900">{h.helper.name}</span>
      {withTask && ` about “${h.task.title}”`}: {h.message} <span className="text-zinc-500">({timeAgo(h.createdAt)})</span>
    </p>
  );
}

function Commitments({ data }: { data: MeetingData }) {
  const { data: me } = useMe();
  const openNewTask = useTaskUi((s) => s.openNewTask);
  const view = data.canRun ? (data.teamId ? "team" : "all") : "mine";
  const { data: tasks } = trpc.tasks.list.useQuery({ view, teamId: data.teamId ?? undefined });
  // A guest from another team: whoever runs the meeting sees the tasks they gave them.
  const { data: given } = trpc.tasks.list.useQuery({ view: "sent" }, { enabled: data.canRun && data.participants.some((p) => p.guest) });
  const byPerson = useMemo(() => {
    const map = new Map<string, TaskItem[]>();
    const all = new Map([...(tasks ?? []), ...(given ?? [])].map((t) => [t.id, t]));
    for (const t of all.values()) {
      if (!map.has(t.assigneeId)) map.set(t.assigneeId, []);
      map.get(t.assigneeId)!.push(t);
    }
    return map;
  }, [tasks, given]);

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
                <p className="text-xs text-zinc-500">
                  {p.guest && "Guest · "}
                  {list.length} open
                </p>
              </div>
              {mode && (mode !== "APPROVAL" || p.guest) && (
                <Button size="sm" variant="secondary" icon="add" onClick={() => openNewTask({ assigneeId: p.id })}>
                  Give a task
                </Button>
              )}
            </div>
            <div className="max-h-72 overflow-y-auto">
              <TaskList tasks={list} empty={<p className="px-4 py-4 text-[13px] text-zinc-500">No open tasks. What will they do this week?</p>} />
            </div>
          </Card>
        );
      })}
      {!data.canRun && <p className="text-[13px] text-zinc-500 md:col-span-2">Your Lead or Deputy adds everyone's tasks during the call. You can add your own with “New task”.</p>}
    </div>
  );
}

function EndMeeting({ open, onClose, data }: { open: boolean; onClose: () => void; data: MeetingData }) {
  const [present, setPresent] = useState<Set<string>>(() => new Set(data.participants.map((p) => p.id)));
  const [notes, setNotes] = useState("");
  const [values, setValues] = useState<Record<string, string>>(() => Object.fromEntries(data.goalsToConfirm.map((g) => [g.id, String(g.currentValue)])));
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
          <Button variant="primary" loading={end.isPending} onClick={() => end.mutate({ meetingId: data.active!.id, attendeeIds: [...present], notes: notes.trim() || undefined, goalValues: Object.entries(values).filter(([, v]) => v !== "" && Number.isFinite(Number(v))).map(([id, v]) => ({ id, value: Number(v) })) })}>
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
                <Avatar name={p.name} size="sm" />
                <span className="flex-1 text-sm text-zinc-800">{p.name}</span>
                <Switch checked={present.has(p.id)} onChange={() => toggle(p.id)} />
              </label>
            ))}
          </div>
        </div>
        {data.goalsToConfirm.length > 0 && (
          <div>
            <p className="mb-2 text-[13px] font-medium text-zinc-800">{data.goalsToConfirm.length === 1 ? "Is this number still right?" : "Are these numbers still right?"}</p>
            <div className="space-y-2">
              {data.goalsToConfirm.map((g) => (
                <label key={g.id} className="flex items-center gap-3 text-sm text-zinc-800">
                  <span className="min-w-0 flex-1">{g.title}</span>
                  <Input type="number" step="any" value={values[g.id] ?? ""} onChange={(e) => setValues((v) => ({ ...v, [g.id]: e.target.value }))} className="w-28" />
                  <span className={isTightUnit(g.unit) ? "text-zinc-600" : "w-16 truncate text-zinc-600"}>{g.unit}</span>
                </label>
              ))}
            </div>
          </div>
        )}
        <div>
          <p className="mb-1.5 text-[13px] font-medium text-zinc-800">Notes (optional)</p>
          <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={3} placeholder="Decisions, follow-ups" />
        </div>
      </div>
    </Modal>
  );
}
