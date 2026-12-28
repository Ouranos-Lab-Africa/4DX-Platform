"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { create } from "zustand";
import { trpc } from "../trpc";
import { useAction, useMe, useTaskUi } from "../app-state";
import { TEAM_ROLE_LABEL } from "../format";
import { roleLabel, type PeopleSort, type SortState } from "../people";
import type { Person } from "../types";
import { Avatar, Badge, Button, cn, ErrorNote, Field, Icon, IconButton, Input, Modal, PageLoading, Segmented, Select, Textarea, toast } from "../ui";

const SORT_LABEL: Record<PeopleSort, string> = { name: "Name", email: "Email", role: "Role", team: "Team", tasks: "Unfinished tasks", added: "Date added" };
/** What a first press on it should show: names from A, but the most tasks and the newest people. */
const first = (by: PeopleSort): SortState => ({ by, down: by === "tasks" || by === "added" });
const nextSort = (was: SortState, by: PeopleSort) => (was.by === by ? { by, down: !was.down } : first(by));

/** The search box and "Sort by" above a list of people. */
export function PeopleBar({ find, onFind, sort, onSort, by, hint, shown, total }: { find: string; onFind: (v: string) => void; sort: SortState; onSort: (s: SortState) => void; by: PeopleSort[]; hint: string; shown: number; total: number }) {
  return (
    <div data-tour="people-find" className="flex flex-wrap items-center gap-x-3 gap-y-2">
      <div className="relative w-full sm:w-80">
        <Icon name="search" className="pointer-events-none absolute left-3 top-2.5 text-[20px] text-zinc-500" />
        <Input type="search" aria-label="Find a person" placeholder={hint} value={find} onChange={(e) => onFind(e.target.value)} className="w-full pl-10" />
      </div>
      <div className="flex items-center gap-1.5">
        <Select aria-label="Sort by" value={sort.by} onChange={(e) => onSort(first(e.target.value as PeopleSort))} className="w-auto">
          {by.map((b) => (
            <option key={b} value={b}>
              Sort by {SORT_LABEL[b].toLowerCase()}
            </option>
          ))}
        </Select>
        <IconButton icon={sort.down ? "arrow_downward" : "arrow_upward"} label="Turn the order around" onClick={() => onSort({ ...sort, down: !sort.down })} />
      </div>
      <p role="status" className="text-[13px] text-zinc-500 sm:ml-auto">{find.trim() ? `${shown} of ${total}` : `${total} ${total === 1 ? "person" : "people"}`}</p>
    </div>
  );
}

/** A column name that sorts by it. */
export function SortTh({ by, sort, onSort, children, className }: { by: PeopleSort; sort: SortState; onSort: (s: SortState) => void; children: React.ReactNode; className?: string }) {
  const on = sort.by === by;
  return (
    <th aria-sort={on ? (sort.down ? "descending" : "ascending") : undefined} className={cn("p-0 font-medium", className)}>
      <button onClick={() => onSort(nextSort(sort, by))} className={cn("flex w-full items-center gap-1 px-3 py-2.5 text-left hover:text-zinc-900", on && "text-zinc-900")}>
        {children}
        <Icon name={on && sort.down ? "arrow_downward" : "arrow_upward"} className={cn("text-[15px]", !on && "opacity-0")} />
      </button>
    </th>
  );
}

export function TeamBadges({ p }: { p: Pick<Person, "orgRole"> & { teams: { id: string; name: string; role: string }[] } }) {
  if (p.teams.length === 0) return <span className="text-xs text-zinc-500">{p.orgRole === "MD" || p.orgRole === "MD_ASSISTANT" ? "Above teams" : "No team"}</span>;
  return (
    <span className="flex flex-wrap gap-1">
      {p.teams.map((t) => (
        <Badge key={t.id} tone={t.role === "LEAD" ? "dark" : "neutral"}>
          {t.name}
          {t.role !== "MEMBER" && ` · ${TEAM_ROLE_LABEL[t.role]}`}
        </Badge>
      ))}
    </span>
  );
}

// ─── One person ─────────────────────────────────────────────────────────────

export const usePersonUi = create<{ id: string | null }>(() => ({ id: null }));
export const openPerson = (id: string) => usePersonUi.setState({ id });

/** Who someone is, and what you can do together. Opened from the People page and from search. */
export function PersonDialog() {
  const id = usePersonUi((s) => s.id);
  const { data } = trpc.people.list.useQuery(undefined, { enabled: Boolean(id), staleTime: 60_000 });
  const close = () => usePersonUi.setState({ id: null });
  const person = data?.people.find((p) => p.id === id);
  if (!id) return null;
  return (
    <Modal open onClose={close} title={person?.name ?? "Person"} savesAsYouGo>
      {person ? <About key={id} p={person} close={close} /> : data ? <p className="text-sm text-zinc-600">This person isn&apos;t in 4DX any more.</p> : <PageLoading kind="rows" />}
    </Modal>
  );
}

function About({ p, close }: { p: Person; close: () => void }) {
  const { data: me } = useMe();
  const router = useRouter();
  const openNewTask = useTaskUi((s) => s.openNewTask);
  const [asking, setAsking] = useState(false);
  const action = useAction();
  const { data: mine } = trpc.tasks.list.useQuery({ view: "mine" }, { enabled: Boolean(me && p.id !== me.id) });
  const invite = trpc.meetings.addGuest.useMutation({ onSuccess: () => action.onSuccess(`${p.name} is in the next meeting. They get a message`), onError: action.onError });
  if (!me) return null;

  const isMe = p.id === me.id;
  const first = p.name.split(" ")[0];
  const go = (href: string) => {
    close();
    router.push(href);
  };
  const myOpen = (mine ?? []).filter((t) => t.status === "TODO" || t.status === "IN_PROGRESS" || t.status === "BLOCKED");
  const iRun = me.teams.filter((t) => t.role === "LEAD" || t.role === "DEPUTY");
  const seesTasks = p.orgRole !== "ADMIN" && (me.isOrgLeader || p.teams.some((t) => iRun.some((m) => m.id === t.id)));
  const openTeams = p.teams.filter((t) => me.isOrgLeader || me.teams.some((m) => m.id === t.id));
  const inLeadership = p.orgRole === "MD" || p.orgRole === "MD_ASSISTANT" || p.teams.some((t) => t.role === "LEAD");
  const meetings = [...iRun.filter((t) => !p.teams.some((x) => x.id === t.id)).map((t) => ({ id: t.id as string | null, name: t.name })), ...(me.isOrgLeader && !inLeadership ? [{ id: null, name: "Leadership" }] : [])];

  return (
    <div className="space-y-5">
      <div className="flex items-start gap-3">
        <Avatar name={p.name} />
        <div className="min-w-0 flex-1 space-y-1.5">
          <p className="text-sm font-medium text-zinc-900">
            {roleLabel(p)}
            {isMe && <span className="font-normal text-zinc-500"> (you)</span>}
          </p>
          <TeamBadges p={p} />
          <p className="flex items-center gap-1 text-sm">
            <a href={`mailto:${p.email}`} className="min-w-0 break-all font-medium text-zinc-900 underline underline-offset-2">
              {p.email}
            </a>
            <IconButton icon="content_copy" label="Copy email" onClick={() => navigator.clipboard.writeText(p.email).then(() => toast("Email copied"), () => toast("Couldn't copy it. Select it and copy it by hand"))} />
          </p>
        </div>
      </div>
      {!isMe &&
        (asking ? (
          <AskHelp p={p} tasks={myOpen} onBack={() => setAsking(false)} onSent={close} />
        ) : (
          <div className="flex flex-wrap gap-2">
            {p.assign && (
              <Button variant="primary" icon="add" onClick={() => { close(); openNewTask({ assigneeId: p.id }); }}>
                Give {first} a task
              </Button>
            )}
            {myOpen.length > 0 && (
              <Button icon="front_hand" onClick={() => setAsking(true)}>
                Ask {first} for help
              </Button>
            )}
            {meetings.map((m) => (
              <Button key={m.id ?? "leadership"} icon="event" loading={invite.isPending && invite.variables?.teamId === m.id} onClick={() => invite.mutate({ teamId: m.id, userId: p.id })}>
                Add to next {m.name} meeting
              </Button>
            ))}
            {seesTasks && (
              <Button icon="checklist" onClick={() => go(`/dashboard?who=${p.id}`)}>
                See {first}&apos;s tasks
              </Button>
            )}
            {openTeams.map((t) => (
              <Button key={t.id} icon="groups" onClick={() => go(`/dashboard/team?team=${t.id}`)}>
                Open {t.name}
              </Button>
            ))}
            {me.isAdmin && (
              <Button icon="admin_panel_settings" onClick={() => go(`/dashboard/admin?find=${encodeURIComponent(p.email)}`)}>
                Change in Admin
              </Button>
            )}
          </div>
        ))}
      {p.assign === "APPROVAL" && !asking && <p className="text-[13px] text-zinc-500">{first} is in another team. That team&apos;s Lead or Deputy says yes first.</p>}
    </div>
  );
}

/** The same "I'm stuck" as on a task, but starting from the person. */
function AskHelp({ p, tasks, onBack, onSent }: { p: Person; tasks: { id: string; title: string }[]; onBack: () => void; onSent: () => void }) {
  const [taskId, setTaskId] = useState(tasks.length === 1 ? tasks[0].id : "");
  const [message, setMessage] = useState("");
  const action = useAction();
  const first = p.name.split(" ")[0];
  const send = trpc.tasks.requestHelp.useMutation({
    onSuccess: () => {
      action.onSuccess(`${first} gets a message`);
      onSent();
    },
    onError: action.onError,
  });
  return (
    <div className="space-y-4">
      <Field label="Which task do you need help with?">
        <Select value={taskId} onChange={(e) => setTaskId(e.target.value)}>
          <option value="">Choose a task</option>
          {tasks.map((t) => (
            <option key={t.id} value={t.id}>
              {t.title}
            </option>
          ))}
        </Select>
      </Field>
      <Field label="What do you need?" hint="The task shows as stuck until they press “Sorted”.">
        <Textarea value={message} onChange={(e) => setMessage(e.target.value)} />
      </Field>
      <ErrorNote error={send.error} />
      <div className="flex justify-end gap-2">
        <Button onClick={onBack}>Back</Button>
        <Button variant="primary" loading={send.isPending} why={!taskId ? "Pick a task first." : !message.trim() && "Say what you need first."} onClick={() => send.mutate({ id: taskId, helperId: p.id, message: message.trim() })}>
          Ask for help
        </Button>
      </div>
    </div>
  );
}

/** The two halves of Team: your own team, and everyone in the company. */
export function TeamTabs({ on }: { on: "team" | "people" }) {
  const router = useRouter();
  return (
    <Segmented
      tour="team-tabs"
      value={on}
      onChange={(v) => router.push(v === "people" ? "/dashboard/people" : "/dashboard/team")}
      options={[
        { value: "team", label: "Team" },
        { value: "people", label: "People" },
      ]}
    />
  );
}
