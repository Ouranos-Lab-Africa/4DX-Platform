"use client";

import { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { replaceQuery } from "@/lib/url";
import { trpc } from "@/lib/trpc";
import { useAction, useMe } from "@/lib/app-state";
import { useHelpPage } from "@/lib/help/tour";
import { PeopleBar, SortTh } from "@/lib/components/people";
import { findPeople, sortPeople, type SortState } from "@/lib/people";
import { WelcomeCard } from "@/lib/help/welcome";
import { fmtDate, ORG_ROLE_LABEL, TEAM_ROLE_LABEL } from "@/lib/format";
import type { RouterOutputs } from "@/lib/types";
import { ask, Avatar, Badge, Button, Card, EmptyState, ErrorNote, Field, Icon, IconButton, Input, Menu, MenuItem, Modal, PageHeader, PageLoading, Segmented, Select } from "@/lib/ui";
import { Connections } from "./connections";

type Overview = RouterOutputs["admin"]["overview"];
type Tab = "people" | "teams" | "org" | "connections";

const ORG_ROLES = ["MEMBER", "MD", "MD_ASSISTANT", "ADMIN"] as const;
const TEAM_ROLES = ["MEMBER", "DEPUTY", "LEAD"] as const;

const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export default function AdminPage() {
  return (
    <Suspense fallback={<PageLoading />}>
      <Admin />
    </Suspense>
  );
}

function Admin() {
  const { data: me } = useMe();
  const params = useSearchParams();
  const tab = (params.get("tab") as Tab) || "people";
  useHelpPage(tab === "teams" ? "adminTeams" : tab === "org" ? "adminOrg" : tab === "connections" ? "adminConnections" : "adminPeople");
  const { data, isLoading } = trpc.admin.overview.useQuery(undefined, { enabled: Boolean(me?.isAdmin) });

  if (!me) return <PageLoading />;
  if (!me.isAdmin) return <EmptyState icon="lock" title="Admins only" />;
  if (isLoading || !data) return <PageLoading />;

  return (
    <div>
      <PageHeader
        title="Admin"
        subtitle={`${data.org.name} · ${count(data.users.filter((u) => !u.deactivatedAt).length, "person", "people")} · ${count(data.teams.length, "team", "teams")}`}
        actions={
          <Segmented
            tour="admin-tabs"
            value={tab}
            onChange={(v) => replaceQuery(v === "people" ? "/dashboard/admin" : `/dashboard/admin?tab=${v}`)}
            options={[
              { value: "people", label: "People" },
              { value: "teams", label: "Teams" },
              { value: "org", label: "Organization" },
              { value: "connections", label: "Connections" },
            ]}
          />
        }
      />
      <WelcomeCard me={me} className="mb-6" />
      {tab === "people" && <People key={params.get("find") ?? ""} data={data} meId={me.id} wanted={params.get("find") ?? ""} />}
      {tab === "teams" && <Teams data={data} />}
      {tab === "org" && <Org data={data} />}
      {tab === "connections" && <Connections people={data.users} />}
    </div>
  );
}

// ─── People ─────────────────────────────────────────────────────────────────

function People({ data, meId, wanted }: { data: Overview; meId: string; /** From a search result: ?find= */ wanted: string }) {
  const [adding, setAdding] = useState(false);
  const [resetting, setResetting] = useState<{ id: string; name: string } | null>(null);
  const action = useAction();
  const setRole = trpc.admin.setOrgRole.useMutation({ onSuccess: () => action.onSuccess("Role updated"), onError: action.onError });
  const del = trpc.admin.deleteUser.useMutation({ onSuccess: () => action.onSuccess("Person removed"), onError: action.onError });
  const [leaving, setLeaving] = useState<Overview["users"][number] | null>(null);
  const switchOn = trpc.admin.switchOn.useMutation({ onSuccess: () => action.onSuccess("They can sign in again. Put them back on a team if you need to"), onError: action.onError });
  const [find, setFind] = useState(wanted);
  const [sort, setSort] = useState<SortState>({ by: "name", down: false });
  const flat = data.users.map((u) => ({ ...u, seats: u.teams, teams: u.teams.map((t) => ({ name: t.team.name, role: t.role })) }));
  // Looked for together, so a likely spelling slip in one list doesn't show next to a real match in the other.
  const hits = new Map(sortPeople(findPeople(flat, find), sort).map((u, i) => [u.id, i]));
  const inOrder = data.users.filter((u) => hits.has(u.id)).sort((a, b) => hits.get(a.id)! - hits.get(b.id)!);
  const here = data.users.filter((u) => !u.deactivatedAt);
  const found = inOrder.filter((u) => !u.deactivatedAt);
  const gone = inOrder.filter((u) => u.deactivatedAt);
  const hasMd = here.some((u) => u.orgRole === "MD");

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-[65ch] text-[13px] leading-relaxed text-zinc-600">
          <span className="font-medium text-zinc-800">MD</span> sets company goals and can give anyone a task. The <span className="font-medium text-zinc-800">MD Assistant</span> does the same, except assign to the MD. Both sit above teams. One of each.
          {!hasMd && <span className="text-amber-700"> Nobody is MD yet.</span>}
        </p>
        <Button variant="primary" icon="person_add" data-tour="admin-add-person" onClick={() => setAdding(true)}>
          Add person
        </Button>
      </div>
      <PeopleBar find={find} onFind={setFind} sort={sort} onSort={setSort} by={["name", "email", "role", "team", "tasks", "added"]} hint="Name, email, role, team, date…" shown={inOrder.length} total={data.users.length} />
      <Card data-tour="admin-people">
        <table className="w-full text-sm max-lg:block">
          <thead className="max-lg:hidden">
            <tr className="border-b border-zinc-100 text-left text-xs text-zinc-500">
              <SortTh by="name" sort={sort} onSort={setSort} className="pl-2">Person</SortTh>
              <SortTh by="role" sort={sort} onSort={setSort}>Role</SortTh>
              <SortTh by="team" sort={sort} onSort={setSort}>Teams</SortTh>
              <SortTh by="tasks" sort={sort} onSort={setSort} className="whitespace-nowrap">Unfinished</SortTh>
              <SortTh by="added" sort={sort} onSort={setSort}>Added</SortTh>
              <th className="w-12 px-3 py-2.5" />
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-100 max-lg:block">
            {found.length === 0 && (
              <tr className="max-lg:block">
                <td colSpan={6} className="px-5 py-8 text-center text-[13px] text-zinc-600 max-lg:block">
                  {gone.length > 0 ? "Only people who are switched off match. They're below." : `Nobody matches “${find.trim()}”.`}
                </td>
              </tr>
            )}
            {found.map((u) => (
              // On small screens each person is a little block instead of a row.
              <tr key={u.id} className="max-lg:grid max-lg:grid-cols-[minmax(0,1fr)_auto] max-lg:items-center max-lg:gap-x-3 max-lg:gap-y-2.5 max-lg:px-4 max-lg:py-3.5 lg:[&>td]:py-3">
                <td className="lg:px-5">
                  <div className="flex items-center gap-2.5">
                    <Avatar name={u.name} />
                    <div>
                      <p className="font-medium text-zinc-900">
                        {u.name}
                        {u.id === meId && <span className="font-normal text-zinc-400"> (you)</span>}
                      </p>
                      <p className="text-xs text-zinc-500">{u.email}</p>
                    </div>
                  </div>
                </td>
                <td className="max-lg:row-start-2 lg:px-3">
                  <Select value={u.orgRole} onChange={async (e) => {
                      const role = e.target.value as (typeof ORG_ROLES)[number];
                      const who = u.id === meId ? "yourself" : u.name;
                      if (await ask({ title: `Make ${who} ${ORG_ROLE_LABEL[role]}?`, body: `What ${u.id === meId ? "you" : "they"} can see and do changes straight away.`, yes: "Change role" })) setRole.mutate({ userId: u.id, role });
                    }} className="h-9 w-40">
                    {ORG_ROLES.map((r) => (
                      <option key={r} value={r}>
                        {ORG_ROLE_LABEL[r]}
                      </option>
                    ))}
                  </Select>
                </td>
                <td className="max-lg:col-span-2 max-lg:row-start-3 lg:px-3">
                  <div className="flex flex-wrap items-center gap-1">
                    {u.teams.length === 0 && <span className="text-xs text-zinc-400">{u.orgRole === "MD" || u.orgRole === "MD_ASSISTANT" ? "Above teams" : "No team"}</span>}
                    {u.teams.map((t) => (
                      <Badge key={t.team.id} tone={t.role === "LEAD" ? "dark" : "neutral"}>
                        {t.team.name}
                        {t.role !== "MEMBER" && ` · ${TEAM_ROLE_LABEL[t.role]}`}
                      </Badge>
                    ))}
                    <span className="text-xs text-zinc-500 lg:hidden">{count(u.openTasks, "unfinished task", "unfinished tasks")} · added {fmtDate(u.createdAt)}</span>
                  </div>
                </td>
                <td className="whitespace-nowrap text-[13px] text-zinc-600 max-lg:hidden lg:px-3">{u.openTasks === 0 ? <span className="text-zinc-400">None</span> : count(u.openTasks, "task", "tasks")}</td>
                <td className="whitespace-nowrap text-[13px] text-zinc-600 max-lg:hidden lg:px-3">{fmtDate(u.createdAt)}</td>
                <td className="max-lg:col-start-2 max-lg:row-start-1 lg:px-3">
                  <Menu trigger={(toggle) => <IconButton icon="more_horiz" label="More" onClick={toggle} />}>
                    {(close) => (
                      <>
                        <MenuItem icon="key" onClick={() => { close(); setResetting({ id: u.id, name: u.name }); }}>
                          Set a new password
                        </MenuItem>
                        {u.id !== meId && (
                          <MenuItem icon="person_off" danger onClick={() => { close(); setLeaving(u); }}>
                            Switch account off
                          </MenuItem>
                        )}
                        {u.id !== meId && (
                          <MenuItem icon="delete" danger onClick={async () => { close(); if (await ask({ title: `Delete ${u.name}?`, body: "Only works for someone who hasn't used 4DX yet. For a person who has left, switch their account off instead.", yes: "Delete", hold: true, danger: true })) del.mutate({ userId: u.id }); }}>
                            Delete
                          </MenuItem>
                        )}
                      </>
                    )}
                  </Menu>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
      {gone.length > 0 && (
        <details className="group" open={Boolean(find.trim()) || undefined}>
          <summary className="flex cursor-pointer list-none items-center gap-1.5 text-[13px] font-medium text-zinc-600 hover:text-zinc-900 [&::-webkit-details-marker]:hidden">
            <Icon name="chevron_right" className="text-[18px] group-open:rotate-90" />
            Switched off ({gone.length})
          </summary>
          <Card className="mt-2 divide-y divide-zinc-100">
            {gone.map((u) => (
              <div key={u.id} className="flex flex-wrap items-center gap-3 px-5 py-3">
                <Avatar name={u.name} />
                <div className="min-w-40 flex-1">
                  <p className="text-sm font-medium text-zinc-700">{u.name}</p>
                  <p className="text-xs text-zinc-500">
                    {u.email} · off since {fmtDate(u.deactivatedAt)}
                    {u.openTasks > 0 && ` · ${u.openTasks} unfinished ${u.openTasks === 1 ? "task" : "tasks"}`}
                  </p>
                </div>
                <Button size="sm" loading={switchOn.isPending && switchOn.variables.userId === u.id} onClick={() => switchOn.mutate({ userId: u.id })}>
                  Switch back on
                </Button>
              </div>
            ))}
          </Card>
        </details>
      )}
      {leaving && <SwitchOff person={leaving} people={here} onClose={() => setLeaving(null)} />}
      <AddPerson open={adding} onClose={() => setAdding(false)} data={data} />
      {resetting && <ResetPassword person={resetting} onClose={() => setResetting(null)} />}
    </div>
  );
}

/** For someone who has left the company. */
function SwitchOff({ person, people, onClose }: { person: Overview["users"][number]; people: Overview["users"]; onClose: () => void }) {
  const first = person.name.split(" ")[0];
  const theirTeams = new Set(person.teams.map((t) => t.team.id));
  const lead = people.find((p) => p.id !== person.id && p.teams.some((t) => theirTeams.has(t.team.id) && t.role === "LEAD"));
  const [heir, setHeir] = useState(lead?.id ?? "");
  const action = useAction();
  const off = trpc.admin.switchOff.useMutation({
    onSuccess: ({ moved }) => {
      action.onSuccess(moved ? `${person.name} is switched off. ${moved} ${moved === 1 ? "task" : "tasks"} handed over` : `${person.name} is switched off`);
      onClose();
    },
    onError: action.onError,
  });
  const n = person.openTasks;
  return (
    <Modal
      open
      onClose={onClose}
      title={`Switch off ${person.name}'s account?`}
      savesAsYouGo
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" className="bg-red-700! text-snow! hover:bg-red-800!" loading={off.isPending} onClick={() => off.mutate({ userId: person.id, handOverTo: heir || null })}>
            Switch off
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <p className="text-sm text-zinc-700">
          {`Use this when someone has left. ${first} can't sign in any more${person.teams.length ? ` and leaves ${person.teams.map((t) => t.team.name).join(" and ")}` : ""}. The work ${first} did stays. You can switch the account back on later.`}
        </p>
        <Field label={n > 0 ? `Who takes over ${first}'s ${n} unfinished ${n === 1 ? "task" : "tasks"}?` : `Who looks after the tasks ${first} gave to others?`} hint={heir ? "They're told, and the tasks move to their list." : n > 0 ? "The tasks stay in 4DX, but nobody will be doing them." : undefined}>
          <Select value={heir} onChange={(e) => setHeir(e.target.value)}>
            <option value="">Nobody for now</option>
            {people
              .filter((p) => p.id !== person.id && p.orgRole !== "ADMIN")
              .map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
          </Select>
        </Field>
      </div>
    </Modal>
  );
}

function AddPerson({ open, onClose, data }: { open: boolean; onClose: () => void; data: Overview }) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [orgRole, setOrgRole] = useState<(typeof ORG_ROLES)[number]>("MEMBER");
  const [teamId, setTeamId] = useState("");
  const [teamRole, setTeamRole] = useState<(typeof TEAM_ROLES)[number]>("MEMBER");
  const action = useAction();
  useEffect(() => {
    if (open) {
      setName("");
      setEmail("");
      setPassword("");
      setOrgRole("MEMBER");
      setTeamId("");
      setTeamRole("MEMBER");
    }
  }, [open]);
  const create = trpc.admin.createUser.useMutation({
    onSuccess: () => {
      action.onSuccess(`${name} added — share their email and password with them`);
      onClose();
    },
    onError: action.onError,
  });
  const aboveTeams = orgRole === "MD" || orgRole === "MD_ASSISTANT";
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Add a person"
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button
            variant="primary"
            loading={create.isPending}
            why={!name.trim() ? "Type their name first." : !/^\S+@\S+\.\S+$/.test(email.trim()) ? "Type their work email, like ada@company.com." : password.length < 8 && "The password needs 8 characters or more."}
            onClick={() => create.mutate({ name: name.trim(), email: email.trim(), password, orgRole, teamId: aboveTeams ? undefined : teamId || undefined, teamRole })}
          >
            Add
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Full name">
            <Input value={name} onChange={(e) => setName(e.target.value)} />
          </Field>
          <Field label="Work email">
            <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
          </Field>
        </div>
        <Field label="Temporary password" hint="At least 8 characters. They can change it in Account settings.">
          <Input value={password} onChange={(e) => setPassword(e.target.value)} />
        </Field>
        <Field label="Role">
          <Select value={orgRole} onChange={(e) => setOrgRole(e.target.value as (typeof ORG_ROLES)[number])}>
            {ORG_ROLES.map((r) => (
              <option key={r} value={r}>
                {ORG_ROLE_LABEL[r]}
              </option>
            ))}
          </Select>
        </Field>
        {!aboveTeams && (
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Team (optional)">
              <Select value={teamId} onChange={(e) => setTeamId(e.target.value)}>
                <option value="">No team yet</option>
                {data.teams.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </Select>
            </Field>
            {teamId && (
              <Field label="Role on the team" hint={teamRole !== "MEMBER" ? "Replaces the current holder, if any." : undefined}>
                <Select value={teamRole} onChange={(e) => setTeamRole(e.target.value as (typeof TEAM_ROLES)[number])}>
                  {TEAM_ROLES.map((r) => (
                    <option key={r} value={r}>
                      {TEAM_ROLE_LABEL[r]}
                    </option>
                  ))}
                </Select>
              </Field>
            )}
          </div>
        )}
        <ErrorNote error={create.error} />
      </div>
    </Modal>
  );
}

function ResetPassword({ person, onClose }: { person: { id: string; name: string }; onClose: () => void }) {
  const [password, setPassword] = useState("");
  const action = useAction();
  const reset = trpc.admin.resetPassword.useMutation({
    onSuccess: () => {
      action.onSuccess("Password set");
      onClose();
    },
    onError: action.onError,
  });
  return (
    <Modal
      open
      onClose={onClose}
      title={`New password for ${person.name}`}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" why={password.length < 8 && "The password needs 8 characters or more."} loading={reset.isPending} onClick={() => reset.mutate({ userId: person.id, password })}>
            Set password
          </Button>
        </>
      }
    >
      <Field label="New password" hint="At least 8 characters. Share it with them privately.">
        <Input autoFocus value={password} onChange={(e) => setPassword(e.target.value)} />
      </Field>
    </Modal>
  );
}

// ─── Teams ──────────────────────────────────────────────────────────────────

function Teams({ data }: { data: Overview }) {
  const [creating, setCreating] = useState(false);
  const [managing, setManaging] = useState<string | null>(null);
  const team = data.teams.find((t) => t.id === managing);
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-[65ch] text-[13px] leading-relaxed text-zinc-600">Each team has one Team Lead and one Deputy. The Deputy runs the team day-to-day alongside the Lead.</p>
        <Button variant="primary" icon="add" data-tour="admin-new-team" onClick={() => setCreating(true)}>
          New team
        </Button>
      </div>
      {data.teams.length === 0 ? (
        <Card>
          <EmptyState icon="groups" title="No teams yet" body="Create your first team, then choose its Lead and Deputy." />
        </Card>
      ) : (
        <div data-tour="admin-team-cards" className="grid gap-3 md:grid-cols-2">
          {data.teams.map((t) => (
            <Card key={t.id} className="p-5">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3 className="text-base font-semibold text-zinc-900">{t.name}</h3>
                  {t.description && <p className="text-[13px] text-zinc-500">{t.description}</p>}
                </div>
                <Button size="sm" onClick={() => setManaging(t.id)}>
                  Manage
                </Button>
              </div>
              <dl className="mt-4 grid grid-cols-[5rem_1fr] gap-y-1.5 text-[13px]">
                <dt className="text-zinc-500">Lead</dt>
                <dd className={t.lead ? "text-zinc-900" : "text-amber-700"}>{t.lead?.name ?? "Not set"}</dd>
                <dt className="text-zinc-500">Deputy</dt>
                <dd className={t.deputy ? "text-zinc-900" : "text-zinc-400"}>{t.deputy?.name ?? "Not set"}</dd>
                <dt className="text-zinc-500">Members</dt>
                <dd className="text-zinc-900">{t.members.filter((m) => m.role === "MEMBER").length}</dd>
              </dl>
            </Card>
          ))}
        </div>
      )}
      <CreateTeam open={creating} onClose={() => setCreating(false)} data={data} />
      {team && <ManageTeam team={team} data={data} onClose={() => setManaging(null)} />}
    </div>
  );
}

function eligible(data: Overview) {
  return data.users.filter((u) => !u.deactivatedAt && (u.orgRole === "MEMBER" || u.orgRole === "ADMIN"));
}

function CreateTeam({ open, onClose, data }: { open: boolean; onClose: () => void; data: Overview }) {
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [leadId, setLeadId] = useState("");
  const [deputyId, setDeputyId] = useState("");
  const action = useAction();
  useEffect(() => {
    if (open) {
      setName("");
      setDescription("");
      setLeadId("");
      setDeputyId("");
    }
  }, [open]);
  const create = trpc.admin.createTeam.useMutation({
    onSuccess: () => {
      action.onSuccess("Team created");
      onClose();
    },
    onError: action.onError,
  });
  const people = eligible(data);
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="New team"
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" why={name.trim().length < 2 && "Give the team a name first."} loading={create.isPending} onClick={() => create.mutate({ name: name.trim(), description: description.trim() || undefined, leadId: leadId || undefined, deputyId: deputyId || undefined })}>
            Create team
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <Field label="Team name">
          <Input autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Network" />
        </Field>
        <Field label="What does the team do? (optional)">
          <Input value={description} onChange={(e) => setDescription(e.target.value)} />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Team Lead">
            <Select value={leadId} onChange={(e) => setLeadId(e.target.value)}>
              <option value="">Choose later</option>
              {people.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Deputy">
            <Select value={deputyId} onChange={(e) => setDeputyId(e.target.value)}>
              <option value="">Choose later</option>
              {people.filter((u) => u.id !== leadId).map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name}
                </option>
              ))}
            </Select>
          </Field>
        </div>
      </div>
    </Modal>
  );
}

function ManageTeam({ team, data, onClose }: { team: Overview["teams"][number]; data: Overview; onClose: () => void }) {
  const [addId, setAddId] = useState("");
  const [addRole, setAddRole] = useState<(typeof TEAM_ROLES)[number]>("MEMBER");
  const action = useAction();
  const add = trpc.teams.addMember.useMutation({ onSuccess: () => { setAddId(""); action.onSuccess("Added"); }, onError: action.onError });
  const setRole = trpc.teams.setRole.useMutation({ onSuccess: () => action.onSuccess("Role updated"), onError: action.onError });
  const remove = trpc.teams.removeMember.useMutation({ onSuccess: () => action.onSuccess("Removed"), onError: action.onError });
  const archive = trpc.admin.archiveTeam.useMutation({ onSuccess: () => { action.onSuccess("Team put away"); onClose(); }, onError: action.onError });
  const ids = new Set(team.members.map((m) => m.id));
  const candidates = eligible(data).filter((u) => !ids.has(u.id));

  return (
    <Modal
      open
      onClose={onClose}
      title={team.name}
      savesAsYouGo
      wide
      footer={
        <>
          <Button variant="danger" className="mr-auto" loading={archive.isPending} onClick={async () => (await ask({ title: `Put ${team.name} away?`, body: "It leaves every list. Its people stay in the company.", yes: "Put away", hold: true, danger: true })) && archive.mutate({ teamId: team.id })}>
            Put team away
          </Button>
          <Button variant="primary" onClick={onClose}>
            Done
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <div className="divide-y divide-zinc-100 rounded-lg border border-zinc-200">
          {team.members.length === 0 && <p className="px-3 py-4 text-[13px] text-zinc-500">Nobody on this team yet.</p>}
          {team.members.map((m) => (
            <div key={m.id} className="flex items-center gap-3 px-3 py-2">
              <Avatar name={m.name} size="sm" />
              <span className="flex-1 text-sm text-zinc-900">{m.name}</span>
              <Select value={m.role} onChange={(e) => setRole.mutate({ teamId: team.id, userId: m.id, role: e.target.value as (typeof TEAM_ROLES)[number] })} className="h-8 w-36 text-[13px]">
                {TEAM_ROLES.map((r) => (
                  <option key={r} value={r}>
                    {TEAM_ROLE_LABEL[r]}
                  </option>
                ))}
              </Select>
              <IconButton icon="close" label="Remove" onClick={async () => (await ask({ title: `Remove ${m.name} from ${team.name}?`, body: "They keep their account and their tasks.", yes: "Remove", danger: true })) && remove.mutate({ teamId: team.id, userId: m.id })} />
            </div>
          ))}
        </div>
        <div className="flex flex-wrap items-end gap-2">
          <Field label="Add someone" className="min-w-48 flex-1">
            <Select value={addId} onChange={(e) => setAddId(e.target.value)}>
              <option value="">Choose…</option>
              {candidates.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="As">
            <Select value={addRole} onChange={(e) => setAddRole(e.target.value as (typeof TEAM_ROLES)[number])} className="w-36">
              {TEAM_ROLES.map((r) => (
                <option key={r} value={r}>
                  {TEAM_ROLE_LABEL[r]}
                </option>
              ))}
            </Select>
          </Field>
          <Button variant="primary" why={!addId && "Pick a person first."} loading={add.isPending} onClick={() => add.mutate({ teamId: team.id, userId: addId, role: addRole })}>
            <Icon name="person_add" className="text-[18px]" />
            Add
          </Button>
        </div>
        <p className="text-xs text-zinc-500">Making someone Lead or Deputy turns the current holder into a Member.</p>
      </div>
    </Modal>
  );
}

// ─── Organization ───────────────────────────────────────────────────────────

const ZONES = ["Africa/Lagos", "Africa/Accra", "Africa/Nairobi", "Africa/Johannesburg", "Africa/Cairo", "Europe/London", "Europe/Paris", "America/New_York", "Asia/Dubai", "UTC"];

function Org({ data }: { data: Overview }) {
  const [name, setName] = useState(data.org.name);
  const [timezone, setTimezone] = useState(data.org.timezone);
  const action = useAction();
  const save = trpc.admin.updateOrg.useMutation({ onSuccess: () => action.onSuccess("Saved"), onError: action.onError });
  const zones = ZONES.includes(data.org.timezone) ? ZONES : [data.org.timezone, ...ZONES];
  return (
    <Card data-tour="admin-org" className="max-w-xl space-y-4 p-5">
      <Field label="Organization name">
        <Input value={name} onChange={(e) => setName(e.target.value)} />
      </Field>
      <Field label="Timezone" hint="Weeks start Monday 00:00 here, and meeting times use it.">
        <Select value={timezone} onChange={(e) => setTimezone(e.target.value)}>
          {zones.map((z) => (
            <option key={z} value={z}>
              {z}
            </option>
          ))}
        </Select>
      </Field>
      <Button variant="primary" loading={save.isPending} onClick={() => save.mutate({ name: name.trim(), timezone })}>
        Save
      </Button>
    </Card>
  );
}
