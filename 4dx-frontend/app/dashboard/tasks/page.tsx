"use client";

import { Suspense, useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { trpc } from "@/lib/trpc";
import { useMe, useTaskUi } from "@/lib/app-state";
import { useHelpPage } from "@/lib/help/tour";
import { QuickAdd, TaskList, TasksEmpty } from "@/lib/components/tasks";
import { Button, Card, PageHeader, PageLoading, Segmented, Select } from "@/lib/ui";

type View = "mine" | "team" | "person" | "blocked" | "approvals" | "sent" | "all";

const EMPTY: Record<View, { title: string; body?: string }> = {
  mine: { title: "No open tasks", body: "Add one above, or switch to Done to see what you've finished." },
  team: { title: "Your team has no open tasks", body: "Give someone a task with “New task”." },
  person: { title: "No open tasks for this person" },
  blocked: { title: "Nothing is blocked", body: "When someone gets stuck, it shows up here." },
  approvals: { title: "No approvals waiting", body: "When another team's lead assigns to your people, you approve it here." },
  sent: { title: "You haven't given anyone a task", body: "Tasks you assign to others appear here so you can follow up." },
  all: { title: "No open tasks in the company" },
};

export default function TasksPage() {
  return (
    <Suspense fallback={<PageLoading />}>
      <Tasks />
    </Suspense>
  );
}

function Tasks() {
  const { data: me } = useMe();
  const params = useSearchParams();
  const router = useRouter();
  useHelpPage("tasks");
  const openNewTask = useTaskUi((s) => s.openNewTask);

  const managesATeam = Boolean(me?.managesATeam);
  const leader = Boolean(me?.isOrgLeader);
  const [view, setView] = useState<View>((params.get("view") as View) || "mine");
  const [personId, setPersonId] = useState<string>(params.get("person") ?? "");
  const [teamId, setTeamId] = useState<string>("");
  const [showDone, setShowDone] = useState(params.get("done") === "1");

  useEffect(() => {
    const v = params.get("view") as View | null;
    if (v) setView(v);
    const p = params.get("person");
    if (p) setPersonId(p);
    if (params.get("done") === "1") setShowDone(true);
  }, [params]);

  const changeView = (v: View) => {
    setView(v);
    router.replace(v === "mine" ? "/dashboard/tasks" : `/dashboard/tasks?view=${v}`, { scroll: false });
  };

  const { data: people } = trpc.people.list.useQuery(undefined, { enabled: managesATeam || leader, staleTime: 60_000 });
  const { data: admin } = trpc.scoreboard.org.useQuery({}, { enabled: leader, staleTime: 60_000 });
  const { data: approvals } = trpc.tasks.list.useQuery({ view: "approvals" }, { enabled: managesATeam });

  const query = trpc.tasks.list.useQuery({
    view,
    personId: view === "person" ? personId || undefined : undefined,
    teamId: view === "team" && teamId ? teamId : undefined,
    showDone,
  }, { enabled: view !== "person" || Boolean(personId) });

  const views = useMemo(() => {
    const v: { value: View; label: string; count?: number }[] = [{ value: "mine", label: "Mine" }];
    if (leader) v.push({ value: "all", label: "Everyone" }, { value: "team", label: "By team" });
    else if (managesATeam) v.push({ value: "team", label: "My team" });
    if (leader || managesATeam) v.push({ value: "person", label: "By person" }, { value: "blocked", label: "Blocked" });
    if (managesATeam) v.push({ value: "approvals", label: "Approvals", count: approvals?.length });
    if (leader || me?.leadsATeam || managesATeam) v.push({ value: "sent", label: "Assigned by me" });
    return v;
  }, [leader, managesATeam, me?.leadsATeam, approvals?.length]);

  // People the viewer can look at: their teams' people (or everyone for the MD/Assistant).
  const visiblePeople = useMemo(() => {
    if (!people || !me) return [];
    if (leader) return people.people.filter((p) => p.orgRole !== "ADMIN");
    const managed = me.teams.filter((t) => t.role === "LEAD" || t.role === "DEPUTY").map((t) => t.id);
    return people.people.filter((p) => p.teams.some((t) => managed.includes(t.id)));
  }, [people, me, leader]);

  if (!me) return <PageLoading />;
  const tasks = query.data ?? [];

  return (
    <div>
      <PageHeader
        title="Tasks"
        actionsTour="page-new-task"
        actions={
          <Button variant="primary" icon="add" onClick={() => openNewTask({})}>
            New task
          </Button>
        }
      />

      <div className="mb-4 flex flex-wrap items-center gap-3">
        {views.length > 1 && <Segmented tour="task-views" value={view} onChange={changeView} options={views} />}
        {view === "person" && (
          <Select value={personId} onChange={(e) => setPersonId(e.target.value)} className="w-auto min-w-52">
            <option value="">Choose a person…</option>
            {visiblePeople.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </Select>
        )}
        {view === "team" && leader && (
          <Select value={teamId} onChange={(e) => setTeamId(e.target.value)} className="w-auto min-w-44">
            <option value="">All teams</option>
            {admin?.teams.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </Select>
        )}
        {view !== "approvals" && (
          <Segmented
            tour="task-open-done"
            className="ml-auto"
            value={showDone ? "done" : "open"}
            onChange={(v) => setShowDone(v === "done")}
            options={[
              { value: "open", label: "Open" },
              { value: "done", label: "Done" },
            ]}
          />
        )}
      </div>

      <Card data-tour="task-list">
        {view === "mine" && !showDone && <QuickAdd />}
        {query.isLoading ? (
          <PageLoading />
        ) : view === "person" && !personId ? (
          <TasksEmpty title="Pick someone to see their tasks" />
        ) : (
          <TaskList
            tasks={tasks}
            showAssignee={view !== "mine"}
            showCreator={view === "mine" || view === "approvals"}
            approval={view === "approvals"}
            empty={<TasksEmpty title={showDone ? "Nothing finished yet" : EMPTY[view].title} body={showDone ? undefined : EMPTY[view].body} />}
          />
        )}
      </Card>
    </div>
  );
}
