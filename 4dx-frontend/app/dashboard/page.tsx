"use client";

import Link from "next/link";
import { trpc } from "@/lib/trpc";
import { useAction, useMe, useTaskUi } from "@/lib/app-state";
import { QuickAdd, TaskList } from "@/lib/components/tasks";
import { LogButton, MeasureNumbers } from "@/lib/components/measures";
import { daysFromToday, plural, timeAgo } from "@/lib/format";
import type { TaskItem } from "@/lib/types";
import { Badge, Button, Card, EmptyState, Icon, PageHeader, PageLoading, SectionTitle } from "@/lib/ui";

function greeting() {
  const h = new Date().getHours();
  return h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
}

function groupTasks(tasks: TaskItem[]) {
  const groups = { overdue: [] as TaskItem[], week: [] as TaskItem[], later: [] as TaskItem[], none: [] as TaskItem[] };
  const sunday = 7 - ((new Date().getDay() + 6) % 7) - 1;
  for (const t of tasks) {
    if (!t.deadline) groups.none.push(t);
    else {
      const d = daysFromToday(new Date(t.deadline));
      if (d < 0) groups.overdue.push(t);
      else if (d <= sunday) groups.week.push(t);
      else groups.later.push(t);
    }
  }
  return groups;
}

export default function MyWeekPage() {
  const { data: me } = useMe();
  const { data, isLoading } = trpc.home.get.useQuery();
  const openTask = useTaskUi((s) => s.openTask);
  const action = useAction();
  const resolveHelp = trpc.tasks.resolveHelp.useMutation({ onSuccess: () => action.onSuccess("Marked as sorted"), onError: action.onError });

  if (isLoading || !data || !me) return <PageLoading />;
  const groups = groupTasks(data.tasks);
  const firstName = me.name.split(" ")[0];
  const adminOnly = me.isAdmin && me.teams.length === 0;

  return (
    <div className="space-y-8">
      <PageHeader
        title={`${greeting()}, ${firstName}`}
        subtitle={
          adminOnly
            ? "You set up the organization. Teams, people and roles live in Admin."
            : `Week of ${data.week.label} · ${plural(data.doneThisWeek, "task")} done so far`
        }
      />

      {data.checklist.map((group) => (
        <Card key={group.title} className="p-5">
          <SectionTitle hint="Finish these and the team has everything it needs.">{group.title}</SectionTitle>
          <ol className="space-y-1">
            {group.steps.map((s, i) => (
              <li key={s.key}>
                <Link href={s.href} className="flex items-center gap-3 rounded-lg px-2 py-2 hover:bg-zinc-50">
                  {s.done ? (
                    <Icon name="check_circle" filled className="text-[22px] text-emerald-600" />
                  ) : (
                    <span className="flex h-[22px] w-[22px] items-center justify-center rounded-full border-2 border-zinc-300 text-[11px] font-semibold text-zinc-500">{i + 1}</span>
                  )}
                  <span className={s.done ? "text-sm text-zinc-400 line-through" : "text-sm font-medium text-zinc-800"}>{s.label}</span>
                  {!s.done && <Icon name="chevron_right" className="ml-auto text-[20px] text-zinc-400" />}
                </Link>
              </li>
            ))}
          </ol>
        </Card>
      ))}

      {data.approvals.length > 0 && (
        <section>
          <SectionTitle count={data.approvals.length} hint="Other teams want to give your people these tasks.">
            Waiting for your approval
          </SectionTitle>
          <Card>
            <TaskList tasks={data.approvals} approval showAssignee showCreator />
          </Card>
        </section>
      )}

      {data.helpRequests.length > 0 && (
        <section>
          <SectionTitle count={data.helpRequests.length}>People asking for your help</SectionTitle>
          <div className="grid gap-3 md:grid-cols-2">
            {data.helpRequests.map((h) => (
              <Card key={h.id} className="border-red-200 p-4">
                <p className="text-[13px] text-zinc-500">
                  <span className="font-medium text-zinc-900">{h.requester.name}</span> · {timeAgo(h.createdAt)}
                </p>
                <p className="mt-1 text-sm font-medium text-zinc-900">{h.task.title}</p>
                <p className="mt-1 whitespace-pre-wrap text-sm text-zinc-700">“{h.message}”</p>
                <div className="mt-3 flex gap-2">
                  <Button size="sm" variant="primary" onClick={() => openTask(h.task.id)}>
                    Open & reply
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => resolveHelp.mutate({ helpRequestId: h.id })}>
                    Mark sorted
                  </Button>
                </div>
              </Card>
            ))}
          </div>
        </section>
      )}

      {data.measures.length > 0 && (
        <section>
          <SectionTitle hint="Lead measures fill up as you finish linked tasks.">Your numbers this week</SectionTitle>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {data.measures.map((m) => (
              <Card key={m.id} className="p-4">
                <div className="mb-3 flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-zinc-900">{m.name}</p>
                    <p className="truncate text-xs text-zinc-500">
                      {m.scope === "me" ? "Your target" : m.scope === "team" ? `${m.teamName} total` : "Company total"} · {m.wigTitle}
                    </p>
                  </div>
                  {m.scope !== "org" && <LogButton leadMeasureId={m.id} name={m.name} unit={m.unit} />}
                </div>
                <MeasureNumbers actual={m.actual} target={m.target} unit={m.unit} health={m.health} />
              </Card>
            ))}
          </div>
        </section>
      )}

      {!adminOnly && (
        <section>
          <SectionTitle
            count={data.tasks.length}
            action={
              <Link href="/dashboard/tasks" className="text-[13px] font-medium text-zinc-500 hover:text-zinc-900">
                All tasks →
              </Link>
            }
          >
            Your tasks
          </SectionTitle>
          <Card>
            <QuickAdd />
            {data.tasks.length === 0 ? (
              <EmptyState icon="task_alt" title="You're clear" body="Nothing open. Add a task above, or check the scoreboard for what moves the goal." compact />
            ) : (
              <>
                <Group title="Overdue" tone="red" tasks={groups.overdue} />
                <Group title="This week" tasks={groups.week} />
                <Group title="Later" tasks={groups.later} />
                <Group title="No deadline" tasks={groups.none} />
              </>
            )}
          </Card>
        </section>
      )}
    </div>
  );
}

function Group({ title, tasks, tone }: { title: string; tasks: TaskItem[]; tone?: "red" }) {
  if (tasks.length === 0) return null;
  return (
    <div>
      <div className="flex items-center gap-2 bg-zinc-50/70 px-4 py-1.5 text-xs font-semibold uppercase tracking-wide text-zinc-500">
        {title}
        {tone === "red" ? <Badge tone="red">{tasks.length}</Badge> : <span className="text-zinc-400">{tasks.length}</span>}
      </div>
      <TaskList tasks={tasks} showCreator />
    </div>
  );
}
