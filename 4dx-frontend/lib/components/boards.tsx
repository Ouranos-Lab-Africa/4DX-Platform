"use client";

import { useState } from "react";
import Link from "next/link";
import { trpc } from "../trpc";
import { managesTeam, useGoalUi, useMe, useMeasureUi } from "../app-state";
import { fmtDate, fmtNumber, fmtOf, fmtUnit, fmtValue, HEALTH_META, isTightUnit, TEAM_ROLE_LABEL, timeAgo, TREND_META, type Tone } from "../format";
import type { Health, OrgBoard, TeamBoard } from "../types";
import { Avatar, Badge, Button, Card, cn, EmptyState, Icon, PageLoading, Progress, SectionTitle } from "../ui";
import { Num } from "../roll";
import { GoalMenu, LeadMeasureForm, UpdateValueForm, WigForm } from "./goal-forms";
import { LogButton, TargetLine } from "./measures";

/*
 * Every line on these boards works the same way: it says how things stand in
 * one glance, and opens to show the detail and what you can do about it.
 */

const MAX_WIGS = 3;

type TeamWig = TeamBoard["wigs"][number];
type TeamLm = TeamWig["leadMeasures"][number];
type OrgWig = OrgBoard["wigs"][number];
type OrgLm = OrgWig["leadMeasures"][number];

const toneHealth = (tone: Tone): Health => (tone === "green" || tone === "amber" || tone === "red" ? tone : "neutral");
const HEALTH_RANK: Record<Health, number> = { red: 0, amber: 1, neutral: 2, green: 3 };

function Row({ summary, children, tour }: { summary: React.ReactNode; children: React.ReactNode; tour?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <div data-tour={tour}>
      <button aria-expanded={open} onClick={() => setOpen((o) => !o)} className="flex w-full items-center gap-3 px-5 py-3 text-left hover:bg-zinc-50">
        {summary}
        <Icon name="expand_more" className={cn("shrink-0 text-[20px] text-zinc-400 transition-transform", open && "rotate-180")} />
      </button>
      {open && <div className="space-y-3 px-5 pb-4 pt-1 text-[13px] text-zinc-600">{children}</div>}
    </div>
  );
}

// ─── Goal ───────────────────────────────────────────────────────────────────

function GoalHeader({ wig, canManage, canLog, compact, teamId, onAddTarget }: { wig: TeamWig | OrgWig; canManage: boolean; canLog: boolean; compact: boolean; teamId: string | null; onAddTarget: () => void }) {
  const { data: me } = useMe();
  const openGoal = useGoalUi((s) => s.openGoal);
  const byItself = wig.source !== "CONFIRM";
  const canUpdate = !compact && !byItself && (canManage || wig.confirmer?.id === me?.id);
  const [updating, setUpdating] = useState(false);
  const [editing, setEditing] = useState(false);
  const [details, setDetails] = useState(false);
  const trend = TREND_META[wig.health.trend];
  const expected = wig.fromValue + (wig.toValue - wig.fromValue) * wig.health.expected;
  const shown = Math.abs(wig.toValue - wig.fromValue) >= 10 ? Math.round(expected) : Math.round(expected * 10) / 10;
  const behind = trend.tone === "amber" || trend.tone === "red";
  return (
    <div className="p-5" data-tour="goal">
      <div className="flex items-start justify-between gap-3">
        <h3 className="min-w-0 text-lg font-semibold leading-snug text-zinc-900">{wig.title}</h3>
        <div className="flex shrink-0 items-center gap-1">
          <Badge tone={trend.tone} className="px-2 py-1">
            {trend.label}
          </Badge>
          {canManage && <GoalMenu wigId={wig.id} onEdit={() => setEditing(true)} onAddTarget={onAddTarget} onCorrect={byItself ? () => setUpdating(true) : undefined} />}
        </div>
      </div>
      <div className="mt-3 flex flex-wrap items-end justify-between gap-3">
        <button className="-mx-2 rounded-lg px-2 text-left text-zinc-600 hover:bg-zinc-50" title="See what moved this number" onClick={() => openGoal(wig.id)}>
          <span className="text-3xl font-semibold tabular-nums tracking-tight text-zinc-900"><Num>{isTightUnit(wig.unit) ? fmtValue(wig.currentValue, wig.unit) : fmtNumber(wig.currentValue)}</Num></span>{" "}
          <span className="text-sm">
            of {isTightUnit(wig.unit) ? fmtValue(wig.toValue, wig.unit) : `${fmtNumber(wig.toValue)} ${fmtUnit(wig.toValue, wig.unit)}`} by {fmtDate(wig.deadline, { day: "numeric", month: "long", year: "numeric" })}
          </span>
        </button>
        {wig.source === "TASKS" && canLog && (
          <span data-tour="goal-actions">
            <LogButton wigId={wig.id} name={wig.title} unit={wig.unit} />
          </span>
        )}
        {canUpdate && (
          <Button size="sm" data-tour="goal-actions" onClick={() => setUpdating(true)}>
            Update number
          </Button>
        )}
      </div>
      <Progress value={wig.health.progress} health={toneHealth(trend.tone)} className="mt-3" />
      <p className="mt-2 text-[13px] text-zinc-500">
        {wig.health.daysLeft > 0 ? `${wig.health.daysLeft} days left` : "Deadline passed"}
        {behind && wig.health.daysLeft > 0 && ` · should be about ${fmtValue(shown, wig.unit)} by now`}
        {" · "}
        <button aria-expanded={details} className="-m-2 p-2 font-medium text-zinc-600 underline underline-offset-2 hover:text-zinc-900" onClick={() => setDetails((d) => !d)}>
          {details ? "Less" : "Details"}
        </button>
      </p>
      {wig.unconfirmed && (
        <button className="mt-3 block w-full rounded-lg bg-amber-50 px-3 py-2.5 text-left text-[13px] text-amber-900 hover:bg-amber-100" onClick={() => openGoal(wig.id)}>
          <span className="font-semibold">Not confirmed yet.</span> It was {fmtValue(wig.unconfirmed.from, wig.unit)} when someone last said it was right. {teamId || wig.unconfirmed.askingLead ? "The Team Lead" : "The MD"} has been asked.
        </button>
      )}
      {wig.working > 0 && (
        <button className="mt-2 block text-[13px] font-medium text-zinc-900 underline underline-offset-2" onClick={() => openGoal(wig.id)}>
          {wig.working} in the works
        </button>
      )}
      {details && (
        <div className="mt-2 space-y-1 text-[13px] text-zinc-600">
          <p>
            Started at {fmtValue(wig.fromValue, wig.unit)}. Number last updated {timeAgo(wig.valueUpdatedAt)}.
          </p>
          <p>
            {wig.source === "TASKS"
              ? "Moves by itself when someone gets a result. Whoever runs this goal is then asked if it's right."
              : wig.source === "TEAM_GOALS"
                ? `Moves by itself with the team goals that count ${wig.unit}. The MD is asked if it's right.`
                : `${wig.confirmer?.name ?? "The Team Lead"} confirms it every week.`}
          </p>
          {"parentWig" in wig && wig.parentWig && (
            <p>
              Helps the company goal “{wig.parentWig.title}”{wig.movesCompany && ", and moves its number too"}.
            </p>
          )}
          {wig.description && <p className="whitespace-pre-wrap">{wig.description}</p>}
        </div>
      )}
      <UpdateValueForm open={updating} onClose={() => setUpdating(false)} wig={wig} />
      <WigForm open={editing} onClose={() => setEditing(false)} teamId={teamId} wig={wig} />
    </div>
  );
}

function TargetsHeading({ weeksAgo, children }: { weeksAgo: number; children?: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between px-5 pb-1 pt-4">
      <h4 className="text-sm font-semibold text-zinc-900">{weeksAgo ? "Last week's targets" : "This week's targets"}</h4>
      {children}
    </div>
  );
}

const AddGoal = ({ count, company, onClick }: { count: number; company?: boolean; onClick: () => void }) => (
  <Button variant="ghost" size="sm" icon="add" data-tour="add-goal" onClick={onClick}>
    Add another {company ? "company " : ""}goal ({count} of {MAX_WIGS})
  </Button>
);

// ─── Team ───────────────────────────────────────────────────────────────────

function TeamTarget({ lm, wig, board, canManage, canLog, weeksAgo }: { lm: TeamLm; wig: TeamWig; board: TeamBoard; canManage: boolean; canLog: boolean; weeksAgo: number }) {
  const openMeasure = useMeasureUi((s) => s.openMeasure);
  const [editing, setEditing] = useState(false);
  const contributors = lm.byPerson
    .map((p) => ({ ...p, person: board.people.find((x) => x.userId === p.userId)! }))
    .filter((p) => p.person && (p.value > 0 || p.person.role !== "LEAD"));
  return (
    <Row tour="lm-row" summary={<TargetLine name={lm.name} actual={lm.actual} target={lm.teamTarget} unit={lm.unit} health={lm.health} />}>
      <p>
        {lm.targetType === "PER_PERSON" ? `Each person does ${fmtNumber(lm.target)} ${lm.unit} a week.` : `The team does ${fmtNumber(lm.target)} ${lm.unit} a week together.`}
        {lm.feeds && ` These also count toward the company's “${lm.feeds.name}”.`}
      </p>
      {contributors.length === 0 ? (
        <p>No one on this team yet. Add people on the Team page.</p>
      ) : (
        <div className="grid gap-x-6 sm:grid-cols-2">
          {contributors.map((c) => (
            <button key={c.userId} title={`See ${c.person.name}'s tasks behind this number`} onClick={() => openMeasure({ leadMeasureId: lm.id, weeksAgo, userId: c.userId, userName: c.person.name })} className="-mx-2 flex items-center gap-2 rounded-md px-2 py-1 text-left hover:bg-zinc-50">
              <Avatar name={c.person.name} size="sm" />
              <span className="flex-1 truncate text-zinc-700">{c.person.name}</span>
              <span className="tabular-nums text-zinc-900">
                <Num>{fmtNumber(c.value)}</Num>
                {lm.targetType === "PER_PERSON" && c.person.role !== "LEAD" && <span className="text-zinc-500"> of {fmtNumber(lm.target)}</span>}
              </span>
            </button>
          ))}
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        <Button size="sm" onClick={() => openMeasure({ leadMeasureId: lm.id, weeksAgo })}>
          See the tasks
        </Button>
        {canLog && <LogButton leadMeasureId={lm.id} name={lm.name} unit={lm.unit} />}
        {canManage && (
          <Button size="sm" icon="edit" onClick={() => setEditing(true)}>
            Edit target
          </Button>
        )}
      </div>
      <LeadMeasureForm open={editing} onClose={() => setEditing(false)} wigId={wig.id} isTeam parentWigId={wig.parentWig?.id} lm={lm} />
    </Row>
  );
}

function PersonRow({ p, weeksAgo, canSeeTasks }: { p: TeamBoard["people"][number]; weeksAgo: number; canSeeTasks: boolean }) {
  const openMeasure = useMeasureUi((s) => s.openMeasure);
  // Late and stuck are about today, so they say nothing about last week.
  const issues = !weeksAgo && [p.overdue > 0 && `${p.overdue} late`, p.blocked > 0 && `${p.blocked} stuck`].filter(Boolean).join(", ");
  const meta = HEALTH_META[p.health];
  const tasksHref = `/dashboard?who=${p.userId}`;
  return (
    <Row
      summary={
        <>
          <Avatar name={p.name} />
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-medium text-zinc-900">
              {p.name} {p.role !== "MEMBER" && <span className="font-normal text-zinc-500">{TEAM_ROLE_LABEL[p.role]}</span>}
            </span>
            {issues && <span className="block text-[13px] text-red-700">{issues}</span>}
          </span>
          <Badge tone={meta.tone}>{meta.label}</Badge>
        </>
      }
    >
      {p.measures.map((m) => (
        <button key={m.leadMeasureId} onClick={() => openMeasure({ leadMeasureId: m.leadMeasureId, weeksAgo, userId: p.userId, userName: p.name })} title="See the tasks behind this number" className="-mx-2 flex w-[calc(100%+1rem)] justify-between gap-3 rounded-md px-2 py-1 text-left hover:bg-zinc-50">
          <span>{m.name}</span>
          <span className="tabular-nums text-zinc-900">
            <Num>{fmtNumber(m.actual)}</Num> <span className="text-zinc-500">of {fmtNumber(m.target)}</span>
          </span>
        </button>
      ))}
      {p.measures.length === 0 && <p>No weekly target of their own, so this is about their tasks.</p>}
      {canSeeTasks ? (
        <div className="flex flex-wrap gap-2">
          <Link href={tasksHref} className="inline-flex h-8 items-center rounded-lg border border-zinc-300 bg-white px-3 font-medium text-zinc-800 hover:bg-zinc-50">
            Open tasks
          </Link>
          {p.blocked > 0 && (
            <Link href={`${tasksHref}&show=stuck`} className="inline-flex h-8 items-center rounded-lg border border-red-200 bg-white px-3 font-medium text-red-700 hover:bg-red-50">
              {p.blocked} stuck
            </Link>
          )}
          <Link href={`${tasksHref}&show=done`} className="inline-flex h-8 items-center rounded-lg border border-zinc-300 bg-white px-3 font-medium text-zinc-800 hover:bg-zinc-50">
            {p.done} finished {weeksAgo ? "last week" : "this week"}
          </Link>
        </div>
      ) : (
        <p>
          {p.done} finished {weeksAgo ? "last week" : "this week"}
        </p>
      )}
    </Row>
  );
}

export function TeamBoardView({ teamId, weeksAgo = 0, compact = false }: { teamId: string; weeksAgo?: number; compact?: boolean }) {
  const { data: me } = useMe();
  const { data: board, isLoading } = trpc.scoreboard.team.useQuery({ teamId, weeksAgo }, { refetchInterval: 60_000 });
  const { data: orgGoals } = trpc.goals.orgGoals.useQuery();
  const [addingGoal, setAddingGoal] = useState(false);
  const [addingLmFor, setAddingLmFor] = useState<TeamWig | null>(null);

  if (isLoading || !board) return <PageLoading />;
  const canManage = !compact && managesTeam(me, teamId);
  const canSeeTasks = managesTeam(me, teamId) || Boolean(me?.isOrgLeader);
  const canLog = !compact && weeksAgo === 0 && Boolean(me?.teams.some((t) => t.id === teamId));
  const people = [...board.people].sort((a, b) => HEALTH_RANK[a.health] - HEALTH_RANK[b.health]);

  return (
    <div className="space-y-8">
      {board.wigs.length === 0 ? (
        <Card>
          <EmptyState
            icon="flag"
            title={`${board.team.name} has no goal yet`}
            body={
              orgGoals?.length === 0
                ? "The MD sets a company goal first. Then the team can set one that helps it."
                : canManage
                  ? "Pick the one result that matters most for the team."
                  : "Your Team Lead or Deputy sets it."
            }
            action={canManage && orgGoals?.length ? <Button variant="primary" icon="flag" onClick={() => setAddingGoal(true)}>Set team goal</Button> : undefined}
          />
        </Card>
      ) : (
        <div className="space-y-4">
          {board.wigs.map((wig) => (
            <Card key={wig.id}>
              <GoalHeader wig={wig} canManage={canManage} canLog={canLog} compact={compact} teamId={teamId} onAddTarget={() => setAddingLmFor(wig)} />
              <div className="border-t border-zinc-100" data-tour="lead-measures">
                {wig.leadMeasures.length === 0 ? (
                  <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 text-[13px] text-zinc-600">
                    <span>No weekly targets yet. {canManage && "What should people do every week to reach this goal?"}</span>
                    {canManage && (
                      <Button size="sm" variant="primary" icon="add" onClick={() => setAddingLmFor(wig)}>
                        Add weekly target
                      </Button>
                    )}
                  </div>
                ) : (
                  <>
                    <TargetsHeading weeksAgo={weeksAgo} />
                    <div className="pb-2">
                      {wig.leadMeasures.map((lm) => (
                        <TeamTarget key={lm.id} lm={lm} wig={wig} board={board} canManage={canManage} canLog={canLog} weeksAgo={weeksAgo} />
                      ))}
                    </div>
                  </>
                )}
              </div>
            </Card>
          ))}
          {canManage && board.wigs.length < MAX_WIGS && <AddGoal count={board.wigs.length} onClick={() => setAddingGoal(true)} />}
        </div>
      )}

      <section data-tour="people-table">
        <SectionTitle>People</SectionTitle>
        <Card className="divide-y divide-zinc-100">
          {people.map((p) => (
            <PersonRow key={p.userId} p={p} weeksAgo={weeksAgo} canSeeTasks={canSeeTasks} />
          ))}
          {people.length === 0 && <EmptyState icon="group" title="No one on this team yet" body="The Team Lead or an Admin adds people." compact />}
        </Card>
      </section>

      <WigForm open={addingGoal} onClose={() => setAddingGoal(false)} teamId={teamId} />
      {addingLmFor && <LeadMeasureForm open onClose={() => setAddingLmFor(null)} wigId={addingLmFor.id} isTeam parentWigId={addingLmFor.parentWig?.id} />}
    </div>
  );
}

// ─── Company ────────────────────────────────────────────────────────────────

function OrgTarget({ lm, canManage, weeksAgo, onEdit }: { lm: OrgLm; canManage: boolean; weeksAgo: number; onEdit: () => void }) {
  const openMeasure = useMeasureUi((s) => s.openMeasure);
  return (
    <Row tour="lm-row" summary={<TargetLine name={lm.name} actual={lm.actual} target={lm.target} unit={lm.unit} health={lm.health} />}>
      {lm.contributions.length === 0 && lm.direct === 0 && <p>No team counts toward this yet. Leads connect their own weekly targets to it.</p>}
      {lm.contributions.map((c) => (
        <button key={c.leadMeasureId} title="See the tasks behind this number" onClick={() => openMeasure({ leadMeasureId: c.leadMeasureId, weeksAgo })} className="-mx-2 flex w-[calc(100%+1rem)] justify-between gap-3 rounded-md px-2 py-1 text-left hover:bg-zinc-50">
          <span>{c.team?.name}</span>
          <span className="tabular-nums text-zinc-900"><Num>{fmtNumber(c.value)}</Num></span>
        </button>
      ))}
      {lm.direct > 0 && (
        <p className="flex justify-between">
          <span>Tasks counted directly</span>
          <span className="tabular-nums text-zinc-900">{fmtNumber(lm.direct)}</span>
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <Button size="sm" onClick={() => openMeasure({ leadMeasureId: lm.id, weeksAgo })}>
          See the tasks
        </Button>
        {canManage && (
          <Button size="sm" icon="edit" onClick={onEdit}>
            Edit target
          </Button>
        )}
      </div>
    </Row>
  );
}

export function OrgBoardView({ weeksAgo = 0, compact = false, onOpenTeam }: { weeksAgo?: number; compact?: boolean; onOpenTeam?: (teamId: string) => void }) {
  const { data: me } = useMe();
  const { data: board, isLoading } = trpc.scoreboard.org.useQuery({ weeksAgo }, { refetchInterval: 60_000 });
  const [addingGoal, setAddingGoal] = useState(false);
  const [addingLmFor, setAddingLmFor] = useState<string | null>(null);
  const [editingLm, setEditingLm] = useState<{ wigId: string; lm: OrgLm } | null>(null);

  if (isLoading || !board) return <PageLoading />;
  const canManage = !compact && Boolean(me?.isOrgLeader);
  // Leads see every team's summary here, but can only open their own team's board.
  const canOpen = (teamId: string) => Boolean(onOpenTeam && (me?.isOrgLeader || me?.isAdmin || me?.teams.some((t) => t.id === teamId)));
  const goalsOf = (teamId: string) => board.wigs.flatMap((w) => w.teamWigs.filter((tw) => tw.team?.id === teamId).map((tw) => ({ ...tw, helps: w.title })));
  /** A team is as well off as the worse of its goal and its week. */
  const teamHealth = (t: OrgBoard["teams"][number]): Health => {
    const goal = t.wigTrend ? toneHealth(TREND_META[t.wigTrend].tone) : t.health;
    return HEALTH_RANK[goal] < HEALTH_RANK[t.health] ? goal : t.health;
  };
  const teams = [...board.teams].sort((a, b) => HEALTH_RANK[teamHealth(a)] - HEALTH_RANK[teamHealth(b)]);

  return (
    <div className="space-y-8">
      {board.wigs.length === 0 && (
        <Card>
          <EmptyState
            icon="flag"
            title="No company goal yet"
            body={canManage ? "Set one to three. Every team's goal then helps one of them." : "The MD sets it. Team goals then help reach it."}
            action={canManage ? <Button variant="primary" icon="flag" onClick={() => setAddingGoal(true)}>Set a company goal</Button> : undefined}
          />
        </Card>
      )}

      {board.wigs.length > 0 && (
        <div className="space-y-4">
          {board.wigs.map((wig) => (
            <Card key={wig.id}>
              <GoalHeader wig={wig} canManage={canManage} canLog={canManage && weeksAgo === 0} compact={compact} teamId={null} onAddTarget={() => setAddingLmFor(wig.id)} />
              <div className="border-t border-zinc-100" data-tour="lead-measures">
                {wig.leadMeasures.length === 0 ? (
                  <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 text-[13px] text-zinc-600">
                    <span>No company weekly targets yet. They say what should happen every week to reach this goal.</span>
                    {canManage && (
                      <Button size="sm" variant="primary" icon="add" onClick={() => setAddingLmFor(wig.id)}>
                        Add weekly target
                      </Button>
                    )}
                  </div>
                ) : (
                  <>
                    <TargetsHeading weeksAgo={weeksAgo} />
                    <div className="pb-2">
                      {wig.leadMeasures.map((lm) => (
                        <OrgTarget key={lm.id} lm={lm} canManage={canManage} weeksAgo={weeksAgo} onEdit={() => setEditingLm({ wigId: wig.id, lm })} />
                      ))}
                    </div>
                  </>
                )}
              </div>
            </Card>
          ))}
          {canManage && board.wigs.length < MAX_WIGS && <AddGoal company count={board.wigs.length} onClick={() => setAddingGoal(true)} />}
        </div>
      )}

      <section data-tour="teams-table">
        <SectionTitle>Teams</SectionTitle>
        <Card className="divide-y divide-zinc-100">
          {teams.map((t) => {
            const goals = goalsOf(t.id);
            const meta = HEALTH_META[teamHealth(t)];
            const issues = !weeksAgo && [t.overdue > 0 && `${t.overdue} late`, t.blocked > 0 && `${t.blocked} stuck`].filter(Boolean).join(", ");
            return (
              <Row
                key={t.id}
                summary={
                  <>
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-medium text-zinc-900">{t.name}</span>
                      <span className="block text-[13px] text-zinc-500">
                        {goals.length ? goals.map((g) => `${g.title}: ${fmtOf(g.currentValue, g.toValue, g.unit)}`).join(" · ") : "No goal yet"}
                      </span>
                      {issues && <span className="block text-[13px] text-red-700">{issues}</span>}
                    </span>
                    <Badge tone={t.wigTrend ? meta.tone : "neutral"}>{t.wigTrend ? meta.label : "No goal"}</Badge>
                  </>
                }
              >
                {goals.map((g) => (
                  <div key={g.id} data-tour="team-goals">
                    <div className="flex justify-between gap-3">
                      <span className="text-zinc-900">{g.title}</span>
                      <span>{TREND_META[g.health.trend].label}</span>
                    </div>
                    <Progress value={g.health.progress} health={toneHealth(TREND_META[g.health.trend].tone)} thin className="my-1.5" />
                    <span>
                      Helps “{g.helps}”{g.movesCompany && ", and moves its number"}
                    </span>
                  </div>
                ))}
                <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-1">
                  <dt>Team Lead</dt>
                  <dd className="text-zinc-900">{t.lead?.name ?? "None yet"}</dd>
                  <dt>Weekly targets done</dt>
                  <dd className="text-zinc-900">{t.hitRate === null ? "No targets yet" : `${Math.round(t.hitRate * 100)}%`}</dd>
                  <dt>Last meeting</dt>
                  <dd className="text-zinc-900">{t.lastMeetingAt ? timeAgo(t.lastMeetingAt) : "Never"}</dd>
                </dl>
                {canOpen(t.id) && (
                  <Button size="sm" onClick={() => onOpenTeam?.(t.id)}>
                    Open {t.name}
                  </Button>
                )}
              </Row>
            );
          })}
          {board.teams.length === 0 && <EmptyState icon="groups" title="No teams yet" body="An Admin makes teams on the Admin page." compact />}
        </Card>
      </section>

      <WigForm open={addingGoal} onClose={() => setAddingGoal(false)} teamId={null} />
      {addingLmFor && <LeadMeasureForm open onClose={() => setAddingLmFor(null)} wigId={addingLmFor} isTeam={false} />}
      {editingLm && <LeadMeasureForm open onClose={() => setEditingLm(null)} wigId={editingLm.wigId} isTeam={false} lm={editingLm.lm} />}
    </div>
  );
}
