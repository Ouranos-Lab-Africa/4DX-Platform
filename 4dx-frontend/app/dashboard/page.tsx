"use client";

import { Suspense, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { trpc } from "@/lib/trpc";
import { replaceQuery } from "@/lib/url";
import { useAction, useGoalUi, useMe, useMeasureUi, useTaskUi } from "@/lib/app-state";
import { useHelpPage } from "@/lib/help/tour";
import { WelcomeCard } from "@/lib/help/welcome";
import { QuickAdd, TaskList, TasksEmpty } from "@/lib/components/tasks";
import { UpdateValueForm } from "@/lib/components/goal-forms";
import { LogButton, TargetLine } from "@/lib/components/measures";
import { daysFromToday, fmtNumber, isLate, isStuck, fmtValue, plural, timeAgo } from "@/lib/format";
import type { Me, RouterOutputs, TaskItem } from "@/lib/types";
import { Avatar, Badge, Button, Card, cn, CountPill, Icon, IconButton, PageHeader, PageLoading, SectionTitle, Segmented, Select } from "@/lib/ui";

type Show = "open" | "stuck" | "done";

/**
 * One page for tasks. ?who= picks whose: nothing for your own, "team" or "all",
 * "team:<id>", a person's id, or "given" for tasks you gave out. ?show= filters.
 */
export default function MyTasksPage() {
  return (
    <Suspense fallback={<PageLoading />}>
      <Tasks />
    </Suspense>
  );
}

function Tasks() {
  const { data: me } = useMe();
  const params = useSearchParams();
  const { data: trouble } = trpc.tasks.othersInTrouble.useQuery(undefined, { enabled: Boolean(me && (me.isOrgLeader || me.managesATeam)) });
  useHelpPage("home");
  if (!me) return <PageLoading />;

  const givesTasks = me.isOrgLeader || me.managesATeam;
  const who = givesTasks ? (params.get("who") ?? "") : "";
  const showParam = params.get("show");
  const show: Show = showParam === "done" ? "done" : showParam === "stuck" && who ? "stuck" : "open";
  const everyone = me.isOrgLeader ? "all" : "team";
  const go = (next: { who?: string; show?: Show }) => {
    const w = next.who ?? who;
    const s = next.show ?? show;
    const q = new URLSearchParams();
    if (w) q.set("who", w);
    if (s !== "open" && (w || s === "done")) q.set("show", s);
    replaceQuery(q.size ? `/dashboard?${q}` : "/dashboard");
  };
  const tab = !who ? "mine" : who === "given" ? "given" : "others";

  return (
    <div>
      <PageHeader
        title={tab === "mine" ? "My tasks" : tab === "given" ? "Tasks I gave out" : me.isOrgLeader ? "Everyone's tasks" : "Team tasks"}
        actions={
          givesTasks && (
            <Segmented
              title={trouble?.count ? `${plural(trouble.count, "task")} late or stuck` : undefined}
              tour="task-views"
              value={tab}
              onChange={(v) => go({ who: v === "mine" ? "" : v === "given" ? "given" : everyone, show: "open" })}
              options={[
                { value: "mine", label: "Mine" },
                { value: "others", label: me.isOrgLeader ? "Everyone" : "My team", count: trouble?.count, urgent: true },
                { value: "given", label: "I gave out" },
              ]}
            />
          )
        }
      />
      {tab === "mine" ? <Mine me={me} show={show} onShow={(s) => go({ show: s })} /> : <Others me={me} who={who} show={show} go={go} everyone={everyone} />}
    </div>
  );
}

// ─── Mine ───────────────────────────────────────────────────────────────────

function groupTasks(tasks: TaskItem[]) {
  const groups = { late: [] as TaskItem[], week: [] as TaskItem[], later: [] as TaskItem[], none: [] as TaskItem[] };
  const sunday = 7 - ((new Date().getDay() + 6) % 7) - 1;
  for (const t of tasks) {
    if (!t.deadline) groups.none.push(t);
    else {
      const d = daysFromToday(new Date(t.deadline));
      if (d < 0) groups.late.push(t);
      else if (d <= sunday) groups.week.push(t);
      else groups.later.push(t);
    }
  }
  return groups;
}

function Mine({ me, show, onShow }: { me: Me; show: Show; onShow: (s: Show) => void }) {
  const { data, isLoading } = trpc.home.get.useQuery();
  const done = trpc.tasks.list.useQuery({ view: "mine", showDone: true }, { enabled: show === "done" });
  const openMeasure = useMeasureUi((s) => s.openMeasure);
  const router = useRouter();
  const adminOnly = me.isAdmin && me.teams.length === 0;
  // An Admin whose set-up is finished has nothing here, so take them to Admin.
  const nothingHere = Boolean(adminOnly && data && data.checklist.length === 0 && data.helpRequests.length === 0);
  const utils = trpc.useUtils();
  useEffect(() => {
    if (!nothingHere) return;
    // Someone may have put them on a team a moment ago, so ask again before sending them away.
    let here = true;
    const go = () => here && router.replace("/dashboard/admin");
    utils.auth.me.fetch(undefined, { staleTime: 5_000 }).then((fresh) => {
      if (!fresh?.teams.length) go();
    }, go);
    return () => {
      here = false;
    };
  }, [nothingHere, router, utils]);

  if (isLoading || !data || nothingHere) return <PageLoading />;
  const groups = groupTasks(data.tasks);

  return (
    <div className="space-y-6">
      <Alerts tasks={data.tasks} />
      <WelcomeCard me={me} />
      {data.checklist.map((group) => (
        <Setup key={group.title} group={group} />
      ))}
      <NeedsYou data={data} />

      {data.measures.length > 0 && (
        <section data-tour="numbers">
          <SectionTitle>{data.measures[0].scope === "me" ? "My targets this week" : data.measures[0].scope === "team" ? "Team targets this week" : "Company targets this week"}</SectionTitle>
          <div className="grid gap-3 sm:grid-cols-2">
            {data.measures.map((m) => (
              <Card key={m.id} className="flex items-center gap-1 p-1.5 pr-3">
                <button
                  className="min-w-0 flex-1 rounded-lg px-3 py-2 text-left hover:bg-zinc-50"
                  title="See the tasks behind this number"
                  onClick={() => openMeasure({ leadMeasureId: m.id, userId: m.scope === "me" ? me.id : undefined, userName: m.scope === "me" ? "you" : undefined })}
                >
                  <TargetLine name={m.name} actual={m.actual} target={m.target} unit={m.unit} health={m.health} note={m.scope === "team" && data.measures.some((x) => x.scope !== "team" || x.teamName !== m.teamName) ? `${m.teamName} total` : undefined} />
                </button>
                {m.scope !== "org" && (
                  <span data-tour="log">
                    <LogButton iconOnly leadMeasureId={m.id} name={m.name} unit={m.unit} />
                  </span>
                )}
              </Card>
            ))}
          </div>
        </section>
      )}

      {!adminOnly && (
        <section data-tour="my-tasks">
          <Card className="overflow-hidden">
            <div className="flex items-center justify-between gap-3 px-4 pt-3">
              <Segmented
                value={show === "done" ? "done" : "open"}
                onChange={onShow}
                options={[
                  { value: "open", label: "To do", count: data.tasks.length },
                  { value: "done", label: "Done" },
                ]}
              />
              <span className={cn("text-[13px]", data.doneThisWeek ? "font-medium text-emerald-700" : "text-zinc-500")}>{plural(data.doneThisWeek, "task")} done this week</span>
            </div>
            {show === "done" ? (
              done.isLoading ? <PageLoading kind="rows" /> : <div className="pt-2"><TaskList tasks={done.data ?? []} showCreator empty={<TasksEmpty title="Nothing finished yet" body="Press the circle next to a task when it's done. It moves here." />} /></div>
            ) : (
              <>
                <QuickAdd />
                {data.tasks.length === 0 ? (
                  <TasksEmpty title="You're all clear" body="Nothing left to do. Add something above when it comes up." />
                ) : (
                  <>
                    <Group title="Late" late tasks={groups.late} />
                    <Group title="This week" tasks={groups.week} />
                    <Group title="Later" tasks={groups.later} />
                    <Group title="No date" tasks={groups.none} />
                  </>
                )}
              </>
            )}
          </Card>
        </section>
      )}
    </div>
  );
}

/** How many of these are late or stuck. Nothing when all is well. */
function Trouble({ tasks }: { tasks: TaskItem[] }) {
  const late = tasks.filter(isLate).length;
  const stuck = tasks.filter(isStuck).length;
  return (
    <span className="flex gap-1.5">
      {late > 0 && <Badge tone="red">{late} late</Badge>}
      {stuck > 0 && <Badge tone="red">{stuck} stuck</Badge>}
    </span>
  );
}

/** First thing on the page when something of yours is wrong. Press one to go to it. */
function Alerts({ tasks }: { tasks: TaskItem[] }) {
  const openTask = useTaskUi((s) => s.openTask);
  const today = tasks.filter((t) => t.deadline && !isStuck(t) && daysFromToday(new Date(t.deadline)) === 0);
  const alerts = [
    { label: "late", icon: "schedule", list: tasks.filter(isLate), look: "bg-red-600 text-snow hover:bg-red-700" },
    { label: "stuck", icon: "block", list: tasks.filter(isStuck), look: "bg-red-600 text-snow hover:bg-red-700" },
    { label: "due today", icon: "today", list: today, look: "bg-amber-400 text-amber-950 hover:bg-amber-500" },
  ].filter((a) => a.list.length > 0);
  if (alerts.length === 0) return null;
  return (
    <div className="-mt-2 flex flex-wrap gap-2">
      {alerts.map((a) => (
        <button
          key={a.label}
          className={cn("inline-flex h-8 items-center gap-1.5 rounded-lg px-3 text-[13px] font-semibold", a.look)}
          onClick={() => (a.list.length === 1 ? openTask(a.list[0].id) : document.getElementById(`task-${a.list[0].id}`)?.scrollIntoView({ behavior: "smooth", block: "center" }))}
        >
          <Icon name={a.icon} className="text-[18px]" />
          {a.list.length} {a.label}
        </button>
      ))}
    </div>
  );
}

function Group({ title, tasks, late }: { title: string; tasks: TaskItem[]; late?: boolean }) {
  if (tasks.length === 0) return null;
  return (
    <div>
      <h3 className={cn("px-4 pb-1 pt-4 text-[13px] font-semibold", late ? "text-red-700" : "text-zinc-500")}>
        {title}
        {late && <CountPill tone="red" className="ml-2">{tasks.length}</CountPill>}
      </h3>
      <TaskList tasks={tasks} showCreator />
    </div>
  );
}

/** Set-up steps: shows the next one, and the rest on request. */
function Setup({ group }: { group: RouterOutputs["home"]["get"]["checklist"][number] }) {
  const [all, setAll] = useState(false);
  const next = group.steps.find((s) => !s.done)!;
  const doneCount = group.steps.filter((s) => s.done).length;
  return (
    <Card data-tour="checklist" className="p-5">
      <div className="flex flex-wrap items-center gap-3">
        <div className="min-w-52 flex-1">
          <p className="text-[13px] text-zinc-500">
            {group.title}: {doneCount} of {group.steps.length} done
          </p>
          <p className="text-sm font-semibold text-zinc-900">Next: {next.label}</p>
        </div>
        <Button size="sm" variant="ghost" onClick={() => setAll((a) => !a)}>
          {all ? "Hide steps" : "All steps"}
        </Button>
        <Link href={next.href} className="inline-flex h-8 items-center rounded-lg bg-zinc-900 px-3 text-[13px] font-medium text-white hover:bg-zinc-700">
          Do this now
        </Link>
      </div>
      {all && (
        <ol className="mt-3 border-t border-zinc-100 pt-2">
          {group.steps.map((s) => (
            <li key={s.key}>
              <Link href={s.href} className="-mx-2 flex items-center gap-3 rounded-lg px-2 py-2 text-sm hover:bg-zinc-50">
                <Icon name={s.done ? "check_circle" : "radio_button_unchecked"} filled={s.done} className={cn("text-[20px]", s.done ? "text-emerald-600" : "text-zinc-400")} />
                <span className={s.done ? "text-zinc-500 line-through" : "font-medium text-zinc-800"}>{s.label}</span>
              </Link>
            </li>
          ))}
        </ol>
      )}
    </Card>
  );
}

/** Everything another person is waiting on you for. */
function NeedsYou({ data }: { data: RouterOutputs["home"]["get"] }) {
  const openTask = useTaskUi((s) => s.openTask);
  const action = useAction();
  const resolveHelp = trpc.tasks.resolveHelp.useMutation({ onSuccess: () => action.onSuccess("Marked as sorted"), onError: action.onError });
  const count = data.approvals.length + data.helpRequests.length + data.goalsToConfirm.length + data.numbers.length;
  if (count === 0) return null;
  return (
    <section data-tour="needs-you">
      <SectionTitle count={count} urgent>Waiting for you</SectionTitle>
      <Card className="divide-y divide-amber-200/70 overflow-hidden border-amber-300 bg-amber-50! shadow-[inset_3px_0_0_var(--color-amber-400)]">
        {data.helpRequests.map((h) => (
          <div key={h.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
            <Avatar name={h.requester.name} />
            <div className="min-w-52 flex-1">
              <p className="text-sm text-zinc-900">
                <span className="font-medium">{h.requester.name}</span> needs your help with “{h.task.title}”
              </p>
              <p className="whitespace-pre-wrap text-[13px] text-zinc-600">
                {h.message} <span className="text-zinc-500">({timeAgo(h.createdAt)})</span>
              </p>
            </div>
            <div className="flex gap-1.5">
              <Button size="sm" onClick={() => resolveHelp.mutate({ helpRequestId: h.id })}>
                Sorted
              </Button>
              <Button size="sm" variant="primary" onClick={() => openTask(h.task.id)}>
                Reply
              </Button>
            </div>
          </div>
        ))}
        {data.numbers.map((n) => (
          <CheckNumber key={n.id} goal={n} />
        ))}
        {data.goalsToConfirm.map((g) => (
          <ConfirmGoal key={g.id} goal={g} />
        ))}
        {data.approvals.length > 0 && (
          <div>
            <p className="px-4 pt-3 text-[13px] text-zinc-600">Another team wants to give your people {data.approvals.length === 1 ? "this task" : "these tasks"}:</p>
            <TaskList tasks={data.approvals} approval showAssignee showCreator />
          </div>
        )}
      </Card>
    </section>
  );
}

/** "Is it still 88%?" once a week, for goals that can't count themselves. */
/** A goal's number moved by itself. Someone has to say it's right. */
function CheckNumber({ goal }: { goal: RouterOutputs["home"]["get"]["numbers"][number] }) {
  const openGoal = useGoalUi((s) => s.openGoal);
  const action = useAction();
  const yes = trpc.goals.confirmNumber.useMutation({ onSuccess: () => action.onSuccess("Thanks. That's confirmed"), onError: action.onError });
  const some = goal.changes.slice(0, 3);
  return (
    <div className="flex flex-wrap items-center gap-3 px-4 py-3">
      <span className="flex h-8 w-8 items-center justify-center rounded-full bg-zinc-100 text-zinc-600">
        <Icon name="flag" className="text-[18px]" />
      </span>
      <button className="min-w-52 flex-1 text-left" onClick={() => openGoal(goal.id)}>
        <p className="text-sm text-zinc-900">
          “{goal.title}” {goal.from === goal.to ? "changed and is still at" : `went from ${fmtValue(goal.from, goal.unit)} to`} <span className="font-medium">{fmtValue(goal.to, goal.unit)}</span>. Is that right?
        </p>
        {some.map((c) => (
          <p key={c.id} className="text-[13px] text-zinc-600">
            {c.delta > 0 ? "+" : "−"}
            {fmtNumber(Math.abs(c.delta))} {[c.who, c.title ?? "updated by hand", c.team, c.note].filter(Boolean).join(" · ")}
          </p>
        ))}
        {goal.changes.length > some.length && <p className="text-[13px] text-zinc-600">and {goal.changes.length - some.length} more</p>}
      </button>
      <div className="flex gap-1.5">
        <Button size="sm" onClick={() => openGoal(goal.id)}>
          No
        </Button>
        <Button size="sm" variant="primary" loading={yes.isPending} onClick={() => yes.mutate({ id: goal.id, changes: goal.changes.map((c) => c.id) })}>
          Yes
        </Button>
      </div>
    </div>
  );
}

function ConfirmGoal({ goal }: { goal: RouterOutputs["home"]["get"]["goalsToConfirm"][number] }) {
  const [changing, setChanging] = useState(false);
  const action = useAction();
  const confirmIt = trpc.goals.updateWigValue.useMutation({ onSuccess: () => action.onSuccess("Thanks. That's confirmed for this week"), onError: action.onError });
  const value = fmtValue(goal.currentValue, goal.unit);
  return (
    <div className="flex flex-wrap items-center gap-3 px-4 py-3">
      <span className="flex h-8 w-8 items-center justify-center rounded-full bg-zinc-100 text-zinc-600">
        <Icon name="flag" className="text-[18px]" />
      </span>
      <div className="min-w-52 flex-1">
        <p className="text-sm text-zinc-900">
          Is “{goal.title}” still at <span className="font-medium">{value}</span>?
        </p>
        <p className="text-[13px] text-zinc-500">
          {goal.teamName ?? "Company"} goal, last checked {timeAgo(goal.valueUpdatedAt)}
        </p>
      </div>
      <div className="flex gap-1.5">
        <Button size="sm" onClick={() => setChanging(true)}>
          No, change it
        </Button>
        <Button size="sm" variant="primary" loading={confirmIt.isPending} onClick={() => confirmIt.mutate({ id: goal.id, currentValue: goal.currentValue })}>
          Yes
        </Button>
      </div>
      <UpdateValueForm open={changing} onClose={() => setChanging(false)} wig={goal} />
    </div>
  );
}

// ─── Other people's ─────────────────────────────────────────────────────────

function Others({ me, who, show, go, everyone }: { me: Me; who: string; show: Show; go: (n: { who?: string; show?: Show }) => void; everyone: string }) {
  const openNewTask = useTaskUi((s) => s.openNewTask);
  const { data: people } = trpc.people.list.useQuery(undefined, { staleTime: 60_000 });
  const teamId = who.startsWith("team:") ? who.slice(5) : undefined;
  const personId = !teamId && !["team", "all", "given"].includes(who) ? who : undefined;
  const query = trpc.tasks.list.useQuery({
    view: who === "given" ? "sent" : personId ? "person" : teamId || who === "team" ? "team" : "all",
    teamId,
    personId,
    showDone: show === "done",
  });

  // People the viewer can look at: their teams' people, or everyone for the MD and Assistant.
  const { visible, teams } = useMemo(() => {
    const managed = me.teams.filter((t) => t.role === "LEAD" || t.role === "DEPUTY");
    const list = (people?.people ?? []).filter((p) => (me.isOrgLeader ? p.orgRole !== "ADMIN" : p.teams.some((t) => managed.some((m) => m.id === t.id))));
    const all = new Map(list.flatMap((p) => p.teams.map((t) => [t.id, t.name] as const)));
    return { visible: list, teams: me.isOrgLeader ? [...all].map(([id, name]) => ({ id, name })) : managed.length > 1 ? managed.map((t) => ({ id: t.id, name: t.name })) : [] };
  }, [people, me]);

  const all = query.data ?? [];
  const tasks = show === "stuck" ? all.filter((t) => t.status === "BLOCKED") : all;
  const byPerson = useMemo(() => {
    const map = new Map<string, { id: string; name: string; tasks: TaskItem[] }>();
    for (const t of tasks) {
      if (!map.has(t.assigneeId)) map.set(t.assigneeId, { id: t.assigneeId, name: t.assignee.name, tasks: [] });
      map.get(t.assigneeId)!.tasks.push(t);
    }
    return [...map.values()].sort((a, b) => a.name.localeCompare(b.name));
  }, [tasks]);
  const canGive = (id: string) => ["DIRECT", "SELF"].includes(people?.people.find((p) => p.id === id)?.assign ?? "");
  const grouped = show === "open" && who !== "given" && !personId;
  const stuck = show === "done" ? 0 : all.filter((t) => t.status === "BLOCKED").length;
  const empty = show === "stuck" ? "Nobody is stuck" : show === "done" ? "Nothing finished yet" : who === "given" ? "You haven't given anyone a task" : "No open tasks";

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center gap-3" data-tour="task-filter">
        {who !== "given" && (
          <Select aria-label="Whose tasks" value={who} onChange={(e) => go({ who: e.target.value })} className="w-auto min-w-52">
            <option value={everyone}>{me.isOrgLeader ? "Everyone" : "Everyone on my team"}</option>
            {teams.length > 0 && (
              <optgroup label="Teams">
                {teams.map((t) => (
                  <option key={t.id} value={`team:${t.id}`}>
                    {t.name}
                  </option>
                ))}
              </optgroup>
            )}
            <optgroup label="People">
              {visible.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </optgroup>
          </Select>
        )}
        <Segmented
          value={show}
          onChange={(s) => go({ show: s })}
          options={[
            { value: "open", label: "To do" },
            { value: "stuck", label: "Stuck", count: stuck, urgent: true },
            { value: "done", label: "Done" },
          ]}
        />
      </div>

      {query.isLoading ? (
        <PageLoading />
      ) : tasks.length === 0 ? (
        <Card>
          <TasksEmpty title={empty} body={show === "stuck" ? "When someone can't go on, their task shows up here." : show === "done" ? "Tasks show up here when they're finished." : "Press “New task” to give someone something to do."} />
        </Card>
      ) : grouped ? (
        <div className="space-y-4">
          {byPerson.map((p) => (
            <Card key={p.id} className="overflow-hidden">
              <div className="flex items-center gap-2.5 px-4 pb-1 pt-3">
                <Avatar name={p.name} />
                <span className="flex-1 text-sm font-semibold text-zinc-900">
                  {p.id === me.id ? "You" : p.name} <span className="font-normal text-zinc-500">{p.tasks.length}</span>
                </span>
                <Trouble tasks={p.tasks} />
                {canGive(p.id) && <IconButton icon="add" label={`Give ${p.name} a task`} onClick={() => openNewTask({ assigneeId: p.id })} />}
              </div>
              <TaskList tasks={p.tasks} />
            </Card>
          ))}
        </div>
      ) : (
        <Card className="overflow-hidden">
          <TaskList tasks={tasks} showAssignee showCreator={Boolean(personId)} />
        </Card>
      )}
    </div>
  );
}
