"use client";

import { useState } from "react";
import Link from "next/link";
import { trpc } from "../trpc";
import { managesTeam, useMe } from "../app-state";
import { fmtDate, fmtNumber, fmtValue, HEALTH_META, TEAM_ROLE_LABEL, timeAgo, TREND_META } from "../format";
import type { Health, OrgBoard, TeamBoard } from "../types";
import { Avatar, Badge, Button, Card, cn, EmptyState, HealthDot, Icon, PageLoading, Progress, SectionTitle } from "../ui";
import { CloseWigMenu, LeadMeasureForm, UpdateValueForm, WigForm } from "./goal-forms";
import { LogButton } from "./measures";

const MAX_WIGS = 3;

type TeamWig = TeamBoard["wigs"][number];
type TeamLm = TeamWig["leadMeasures"][number];

function WigHeader({ wig, canManage, teamId }: { wig: TeamWig | OrgBoard["wigs"][number]; canManage: boolean; teamId: string | null }) {
  const [updating, setUpdating] = useState(false);
  const [editing, setEditing] = useState(false);
  const trend = TREND_META[wig.health.trend];
  const progressHealth: Health = trend.tone === "green" ? "green" : trend.tone === "amber" ? "amber" : "red";
  return (
    <div className="p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          {"parentWig" in wig && wig.parentWig && (
            <p className="mb-1 inline-flex items-center gap-1 text-xs text-zinc-500">
              <Icon name="subdirectory_arrow_right" className="text-[14px]" />
              Supports: {wig.parentWig.title}
            </p>
          )}
          <h3 className="text-lg font-semibold text-zinc-900">{wig.title}</h3>
          <p className="text-[13px] text-zinc-500">
            From {fmtValue(wig.fromValue, wig.unit)} to {fmtValue(wig.toValue, wig.unit)} by {fmtDate(wig.deadline, { day: "numeric", month: "long", year: "numeric" })}
          </p>
        </div>
        <div className="flex items-center gap-1">
          <Badge tone={trend.tone}>{trend.label}</Badge>
          {canManage && (
            <>
              <Button size="sm" variant="secondary" onClick={() => setUpdating(true)}>
                Update number
              </Button>
              <Button size="sm" variant="ghost" icon="edit" onClick={() => setEditing(true)} aria-label="Edit goal" />
              <CloseWigMenu wigId={wig.id} />
            </>
          )}
        </div>
      </div>
      <div className="mt-4 flex items-end gap-6">
        <div>
          <span className="text-4xl font-semibold tabular-nums tracking-tight text-zinc-900">{fmtNumber(wig.currentValue)}</span>
          <span className="ml-1.5 text-sm text-zinc-500">{wig.unit}</span>
        </div>
        <div className="flex-1 pb-2">
          <Progress value={wig.health.progress} marker={wig.health.expected} health={progressHealth} />
          <div className="mt-1.5 flex justify-between text-xs text-zinc-500">
            <span>{Math.round(wig.health.progress * 100)}% there · should be ~{Math.round(wig.health.expected * 100)}% by now</span>
            <span>{wig.health.daysLeft > 0 ? `${wig.health.daysLeft} days left` : "Deadline passed"}</span>
          </div>
        </div>
      </div>
      <p className="mt-2 text-[11px] text-zinc-400">Number last updated {timeAgo(wig.valueUpdatedAt)}</p>
      <UpdateValueForm open={updating} onClose={() => setUpdating(false)} wig={wig} />
      <WigForm open={editing} onClose={() => setEditing(false)} teamId={teamId} wig={wig} />
    </div>
  );
}

function TeamLeadMeasureRow({ lm, wig, board, canManage, canLog, pace }: { lm: TeamLm; wig: TeamWig; board: TeamBoard; canManage: boolean; canLog: boolean; pace: number }) {
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState(false);
  const contributors = lm.byPerson
    .map((p) => ({ ...p, person: board.people.find((x) => x.userId === p.userId)! }))
    .filter((p) => p.person && (p.value > 0 || p.person.role !== "LEAD"));
  return (
    <div className="px-5 py-3.5">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <button className="flex min-w-0 flex-1 items-center gap-2.5 text-left" onClick={() => setOpen((o) => !o)}>
          <HealthDot health={lm.health} />
          <span className="min-w-0">
            <span className="block text-sm font-medium text-zinc-900">{lm.name}</span>
            <span className="block text-xs text-zinc-500">
              {lm.targetType === "PER_PERSON" ? `${fmtNumber(lm.target)} ${lm.unit} per person / week` : `${fmtNumber(lm.target)} ${lm.unit} / week`}
              {lm.feeds && <> · counts toward company “{lm.feeds.name}”</>}
            </span>
          </span>
          <Icon name={open ? "expand_less" : "expand_more"} className="text-[18px] text-zinc-400" />
        </button>
        <div className="w-full sm:w-56">
          <div className="mb-1 flex justify-between text-xs">
            <span className="font-medium tabular-nums text-zinc-900">
              {fmtNumber(lm.actual)} / {fmtNumber(lm.teamTarget)}
            </span>
            <span className="text-zinc-500">{HEALTH_META[lm.health].label}</span>
          </div>
          <Progress value={lm.teamTarget ? lm.actual / lm.teamTarget : 0} marker={pace < 1 ? pace : undefined} health={lm.health} thin />
        </div>
        <div className="flex gap-1">
          {canLog && <LogButton leadMeasureId={lm.id} name={lm.name} unit={lm.unit} />}
          {canManage && <Button size="sm" variant="ghost" icon="edit" aria-label="Edit lead measure" onClick={() => setEditing(true)} />}
        </div>
      </div>
      {open && (
        <div className="mt-3 grid gap-x-6 gap-y-1.5 pl-5 sm:grid-cols-2">
          {contributors.length === 0 && <p className="text-xs text-zinc-500">No one on this team yet.</p>}
          {contributors.map((c) => (
            <div key={c.userId} className="flex items-center gap-2 text-[13px]">
              <Avatar name={c.person.name} size="sm" />
              <span className="flex-1 truncate text-zinc-700">{c.person.name}</span>
              <span className="tabular-nums text-zinc-900">
                {fmtNumber(c.value)}
                {lm.targetType === "PER_PERSON" && c.person.role !== "LEAD" && <span className="text-zinc-400"> / {fmtNumber(lm.target)}</span>}
              </span>
            </div>
          ))}
        </div>
      )}
      <LeadMeasureForm open={editing} onClose={() => setEditing(false)} wigId={wig.id} isTeam parentWigId={wig.parentWig?.id} lm={lm} />
    </div>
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
  const canLog = !compact && Boolean(me?.teams.some((t) => t.id === teamId));

  return (
    <div className="space-y-6">
      {board.wigs.length === 0 ? (
        <Card>
          <EmptyState
            icon="flag"
            title={`${board.team.name} has no goal yet`}
            body={
              orgGoals?.length === 0
                ? "Team goals support company goals, and the MD hasn't set one yet."
                : canManage
                  ? "Set the one result that matters most. Everything else (lead measures, tasks, the weekly meeting) hangs off it."
                  : "Your Team Lead or Deputy sets it."
            }
            action={canManage && orgGoals?.length ? <Button variant="primary" icon="flag" onClick={() => setAddingGoal(true)}>Set team goal</Button> : undefined}
          />
        </Card>
      ) : (
        board.wigs.map((wig) => (
          <Card key={wig.id}>
            <WigHeader wig={wig} canManage={canManage} teamId={teamId} />
            <div className="border-t border-zinc-100">
              <div className="flex items-center justify-between px-5 pt-3">
                <h4 className="text-xs font-semibold uppercase tracking-wide text-zinc-500">Lead measures {weeksAgo ? "last week" : "this week"}</h4>
                {canManage && (
                  <Button size="sm" variant="ghost" icon="add" onClick={() => setAddingLmFor(wig)}>
                    Add
                  </Button>
                )}
              </div>
              {wig.leadMeasures.length === 0 ? (
                <p className="px-5 py-4 text-[13px] text-zinc-500">No lead measures yet. {canManage ? "Add the 1–3 weekly actions that will move this number." : ""}</p>
              ) : (
                <div className="divide-y divide-zinc-100">
                  {wig.leadMeasures.map((lm) => (
                    <TeamLeadMeasureRow key={lm.id} lm={lm} wig={wig} board={board} canManage={canManage} canLog={canLog && weeksAgo === 0} pace={board.pace} />
                  ))}
                </div>
              )}
            </div>
          </Card>
        ))
      )}

      {canManage && board.wigs.length > 0 && board.wigs.length < MAX_WIGS && (
        <button onClick={() => setAddingGoal(true)} className="flex w-full items-center justify-center gap-2 rounded-xl border border-dashed border-zinc-300 py-3 text-[13px] font-medium text-zinc-500 hover:border-zinc-400 hover:text-zinc-800">
          <Icon name="add" className="text-[18px]" />
          Add another goal ({board.wigs.length} of {MAX_WIGS})
        </button>
      )}

      <section>
        <SectionTitle hint={board.pace > 0 && board.pace < 1 ? `Judged against where people should be by now (${Math.round(board.pace * 100)}% of the week).` : undefined}>Who's on track</SectionTitle>
        <Card className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-sm">
            <thead>
              <tr className="border-b border-zinc-100 text-left text-xs text-zinc-500">
                <th className="px-5 py-2.5 font-medium">Person</th>
                <th className="px-3 py-2.5 font-medium">Lead measures</th>
                <th className="px-3 py-2.5 text-right font-medium">Done</th>
                <th className="px-3 py-2.5 text-right font-medium">Overdue</th>
                <th className="px-3 py-2.5 text-right font-medium">Blocked</th>
                <th className="px-5 py-2.5 font-medium">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-50">
              {board.people.map((p) => (
                <tr key={p.userId}>
                  <td className="px-5 py-3">
                    <div className="flex items-center gap-2.5">
                      <Avatar name={p.name} />
                      <div>
                        {canManage ? (
                          <Link href={`/dashboard/tasks?view=person&person=${p.userId}`} className="font-medium text-zinc-900 hover:underline">
                            {p.name}
                          </Link>
                        ) : (
                          <span className="font-medium text-zinc-900">{p.name}</span>
                        )}
                        <p className="text-xs text-zinc-500">{TEAM_ROLE_LABEL[p.role]}</p>
                      </div>
                    </div>
                  </td>
                  <td className="px-3 py-3">
                    {p.measures.length === 0 ? (
                      <span className="text-xs text-zinc-400">—</span>
                    ) : (
                      <div className="flex flex-wrap gap-x-4 gap-y-1">
                        {p.measures.map((m) => (
                          <span key={m.leadMeasureId} className="text-xs text-zinc-600">
                            <span className={cn("font-semibold tabular-nums", m.actual >= m.target ? "text-emerald-700" : "text-zinc-900")}>
                              {fmtNumber(m.actual)}/{fmtNumber(m.target)}
                            </span>{" "}
                            {m.unit}
                          </span>
                        ))}
                      </div>
                    )}
                  </td>
                  <td className="px-3 py-3 text-right tabular-nums">{p.done}</td>
                  <td className={cn("px-3 py-3 text-right tabular-nums", p.overdue > 0 && "font-semibold text-red-700")}>{p.overdue}</td>
                  <td className={cn("px-3 py-3 text-right tabular-nums", p.blocked > 0 && "font-semibold text-red-700")}>{p.blocked}</td>
                  <td className="px-5 py-3">
                    <span className="inline-flex items-center gap-1.5 text-xs text-zinc-600">
                      <HealthDot health={p.health} />
                      {HEALTH_META[p.health].label}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      </section>

      <WigForm open={addingGoal} onClose={() => setAddingGoal(false)} teamId={teamId} />
      {addingLmFor && <LeadMeasureForm open onClose={() => setAddingLmFor(null)} wigId={addingLmFor.id} isTeam parentWigId={addingLmFor.parentWig?.id} />}
    </div>
  );
}

// ─── Company ────────────────────────────────────────────────────────────────

export function OrgBoardView({ weeksAgo = 0, compact = false, onOpenTeam }: { weeksAgo?: number; compact?: boolean; onOpenTeam?: (teamId: string) => void }) {
  const { data: me } = useMe();
  const { data: board, isLoading } = trpc.scoreboard.org.useQuery({ weeksAgo }, { refetchInterval: 60_000 });
  const [addingGoal, setAddingGoal] = useState(false);
  const [addingLmFor, setAddingLmFor] = useState<string | null>(null);
  const [editingLm, setEditingLm] = useState<{ wigId: string; lm: OrgBoard["wigs"][number]["leadMeasures"][number] } | null>(null);

  if (isLoading || !board) return <PageLoading />;
  const canManage = !compact && Boolean(me?.isOrgLeader);

  return (
    <div className="space-y-6">
      {board.wigs.length === 0 && (
        <Card>
          <EmptyState
            icon="flag"
            title="No company goals yet"
            body={canManage ? "Set up to three. Every team goal will support one of them." : "The MD sets the company goals. Team goals hang off them."}
            action={canManage ? <Button variant="primary" icon="flag" onClick={() => setAddingGoal(true)}>Set a company goal</Button> : undefined}
          />
        </Card>
      )}

      {board.wigs.map((wig) => (
        <Card key={wig.id}>
          <WigHeader wig={wig} canManage={canManage} teamId={null} />

          <div className="border-t border-zinc-100">
            <div className="flex items-center justify-between px-5 pt-3">
              <h4 className="text-xs font-semibold uppercase tracking-wide text-zinc-500">Company lead measures {weeksAgo ? "last week" : "this week"}</h4>
              {canManage && (
                <Button size="sm" variant="ghost" icon="add" onClick={() => setAddingLmFor(wig.id)}>
                  Add
                </Button>
              )}
            </div>
            {wig.leadMeasures.length === 0 ? (
              <p className="px-5 py-4 text-[13px] text-zinc-500">No company lead measures yet.</p>
            ) : (
              <div className="divide-y divide-zinc-100">
                {wig.leadMeasures.map((lm) => (
                  <div key={lm.id} className="px-5 py-3.5">
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                      <div className="flex min-w-0 flex-1 items-center gap-2.5">
                        <HealthDot health={lm.health} />
                        <div>
                          <p className="text-sm font-medium text-zinc-900">{lm.name}</p>
                          <p className="text-xs text-zinc-500">
                            {fmtNumber(lm.target)} {lm.unit} / week
                          </p>
                        </div>
                      </div>
                      <div className="w-full sm:w-56">
                        <div className="mb-1 flex justify-between text-xs">
                          <span className="font-medium tabular-nums text-zinc-900">
                            {fmtNumber(lm.actual)} / {fmtNumber(lm.target)}
                          </span>
                          <span className="text-zinc-500">{HEALTH_META[lm.health].label}</span>
                        </div>
                        <Progress value={lm.target ? lm.actual / lm.target : 0} marker={board.pace < 1 ? board.pace : undefined} health={lm.health} thin />
                      </div>
                      {canManage && <Button size="sm" variant="ghost" icon="edit" aria-label="Edit" onClick={() => setEditingLm({ wigId: wig.id, lm })} />}
                    </div>
                    <div className="mt-2 flex flex-wrap gap-2 pl-5">
                      {lm.contributions.map((c) => (
                        <Badge key={c.leadMeasureId} tone="neutral">
                          {c.team?.name}: {fmtNumber(c.value)}
                        </Badge>
                      ))}
                      {lm.direct > 0 && <Badge tone="neutral">Direct: {fmtNumber(lm.direct)}</Badge>}
                      {lm.contributions.length === 0 && <span className="text-xs text-zinc-400">No team lead measures feed this yet.</span>}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="border-t border-zinc-100 px-5 py-3">
            <h4 className="mb-2 text-xs font-semibold uppercase tracking-wide text-zinc-500">Team goals supporting this</h4>
            {wig.teamWigs.length === 0 ? (
              <p className="text-[13px] text-zinc-500">No team has set a goal under this yet.</p>
            ) : (
              <div className="grid gap-2 md:grid-cols-2">
                {wig.teamWigs.map((tw) => {
                  const t = TREND_META[tw.health.trend];
                  return (
                    <button key={tw.id} onClick={() => tw.team && onOpenTeam?.(tw.team.id)} className="rounded-lg border border-zinc-200 p-3 text-left hover:border-zinc-300">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-medium text-zinc-500">{tw.team?.name}</span>
                        <Badge tone={t.tone}>{t.label}</Badge>
                      </div>
                      <p className="mt-1 text-sm font-medium text-zinc-900">{tw.title}</p>
                      <Progress value={tw.health.progress} marker={tw.health.expected} health={t.tone === "green" ? "green" : t.tone === "amber" ? "amber" : "red"} thin className="mt-2" />
                      <p className="mt-1 text-xs text-zinc-500">
                        {fmtValue(tw.currentValue, tw.unit)} of {fmtValue(tw.toValue, tw.unit)}
                      </p>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </Card>
      ))}

      {canManage && board.wigs.length > 0 && board.wigs.length < MAX_WIGS && (
        <button onClick={() => setAddingGoal(true)} className="flex w-full items-center justify-center gap-2 rounded-xl border border-dashed border-zinc-300 py-3 text-[13px] font-medium text-zinc-500 hover:border-zinc-400 hover:text-zinc-800">
          <Icon name="add" className="text-[18px]" />
          Add another company goal ({board.wigs.length} of {MAX_WIGS})
        </button>
      )}

      <section>
        <SectionTitle>Teams</SectionTitle>
        <Card className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-sm">
            <thead>
              <tr className="border-b border-zinc-100 text-left text-xs text-zinc-500">
                <th className="px-5 py-2.5 font-medium">Team</th>
                <th className="px-3 py-2.5 font-medium">Goal</th>
                <th className="px-3 py-2.5 text-right font-medium">Lead measures hit</th>
                <th className="px-3 py-2.5 text-right font-medium">Overdue</th>
                <th className="px-3 py-2.5 text-right font-medium">Blocked</th>
                <th className="px-3 py-2.5 font-medium">Last meeting</th>
                <th className="px-5 py-2.5 font-medium">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-50">
              {board.teams.map((t) => (
                <tr key={t.id} className={onOpenTeam ? "cursor-pointer hover:bg-zinc-50" : undefined} onClick={() => onOpenTeam?.(t.id)}>
                  <td className="px-5 py-3">
                    <p className="font-medium text-zinc-900">{t.name}</p>
                    <p className="text-xs text-zinc-500">{t.lead ? `Lead: ${t.lead.name}` : "No lead yet"}</p>
                  </td>
                  <td className="px-3 py-3">{t.wigTrend ? <Badge tone={TREND_META[t.wigTrend].tone}>{TREND_META[t.wigTrend].label}</Badge> : <span className="text-xs text-zinc-400">No goal</span>}</td>
                  <td className="px-3 py-3 text-right tabular-nums">{t.hitRate === null ? "—" : `${Math.round(t.hitRate * 100)}%`}</td>
                  <td className={cn("px-3 py-3 text-right tabular-nums", t.overdue > 0 && "font-semibold text-red-700")}>{t.overdue}</td>
                  <td className={cn("px-3 py-3 text-right tabular-nums", t.blocked > 0 && "font-semibold text-red-700")}>{t.blocked}</td>
                  <td className="px-3 py-3 text-xs text-zinc-600">{t.lastMeetingAt ? timeAgo(t.lastMeetingAt) : "Never"}</td>
                  <td className="px-5 py-3">
                    <span className="inline-flex items-center gap-1.5 text-xs text-zinc-600">
                      <HealthDot health={t.health} />
                      {HEALTH_META[t.health].label}
                    </span>
                  </td>
                </tr>
              ))}
              {board.teams.length === 0 && (
                <tr>
                  <td colSpan={7} className="px-5 py-6 text-center text-[13px] text-zinc-500">
                    No teams yet. An Admin creates them.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </Card>
      </section>

      <WigForm open={addingGoal} onClose={() => setAddingGoal(false)} teamId={null} />
      {addingLmFor && <LeadMeasureForm open onClose={() => setAddingLmFor(null)} wigId={addingLmFor} isTeam={false} />}
      {editingLm && <LeadMeasureForm open onClose={() => setEditingLm(null)} wigId={editingLm.wigId} isTeam={false} lm={editingLm.lm} />}
    </div>
  );
}
