"use client";

import { useState } from "react";
import { trpc } from "../trpc";
import { useAction, useGoalUi, useMeasureUi, useSeen, useTaskUi } from "../app-state";
import { fmtDateTime, fmtNumber, fmtUnit, fmtValue, HEALTH_META, timeAgo } from "../format";
import type { Health, RouterOutputs } from "../types";
import { Avatar, Badge, Button, EmptyState, ErrorNote, Field, Icon, IconButton, Input, Modal, PageLoading, Progress } from "../ui";
import { Num } from "../roll";
import { SendBack } from "./tasks";
import { UpdateValueForm } from "./goal-forms";

/** Record work done without a task. Creates a completed, linked task. */
export function LogButton({ leadMeasureId, wigId, name, unit, iconOnly }: { leadMeasureId?: string; wigId?: string; name: string; unit: string; iconOnly?: boolean }) {
  const [open, setOpen] = useState(false);
  const [amount, setAmount] = useState("1");
  const [note, setNote] = useState("");
  const action = useAction();
  const log = trpc.tasks.quickLog.useMutation({
    onSuccess: (t) => {
      action.onSuccess(`Added ${amount} ${fmtUnit(Number(amount), unit)}`);
      setOpen(false);
      setAmount("1");
      setNote("");
    },
    onError: action.onError,
  });
  return (
    <>
      {iconOnly ? (
        <IconButton icon="add" label={`Add ${unit} you've already done`} className="border border-zinc-200" onClick={() => setOpen(true)} />
      ) : (
        <Button size="sm" variant="secondary" icon="add" onClick={() => setOpen(true)}>
          {wigId ? `Add ${unit}` : `Add ${unit} I've done`}
        </Button>
      )}
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title={`Add to ${name}`}
        footer={
          <>
            <Button onClick={() => setOpen(false)}>Cancel</Button>
            <Button variant="primary" loading={log.isPending} why={!(Number(amount) > 0) && "Type how many. It has to be more than 0."} onClick={() => log.mutate({ leadMeasureId, wigId, amount: Number(amount), note: note.trim() || undefined })}>
              Add {amount} {fmtUnit(Number(amount), unit)}
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <p className="text-[13px] text-zinc-600">{wigId ? "For a result that wasn't on anyone's task list. The goal moves right away, and whoever runs it is asked if that's right." : "For work you've already done that wasn't on your task list."}</p>
          <Field label={`How many ${unit}?`}>
            <Input autoFocus type="number" min="0.1" step="any" value={amount} onChange={(e) => setAmount(e.target.value)} className="max-w-32" />
          </Field>
          <Field label="What was it? (optional)">
            <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder={wigId ? "e.g. The demo went well" : "e.g. Checks at the Ikeja site"} />
          </Field>
        </div>
      </Modal>
    </>
  );
}

/** Opens from any lead-measure number: the finished tasks that add up to it. */
export function MeasureDetailDialog() {
  const { detail, closeMeasure } = useMeasureUi();
  const openTask = useTaskUi((s) => s.openTask);
  const { data, isLoading, error } = trpc.scoreboard.measure.useQuery(
    { leadMeasureId: detail?.leadMeasureId ?? "", weeksAgo: detail?.weeksAgo ?? 0, userId: detail?.userId },
    { enabled: Boolean(detail) },
  );
  return (
    <Modal open={Boolean(detail)} onClose={closeMeasure} title={data?.name ?? "Weekly target"}>
      {isLoading && <PageLoading kind="rows" />}
      <ErrorNote error={error} />
      {data && (
        <div>
          <p className="text-[13px] text-zinc-600">
            <span className="text-2xl font-semibold tabular-nums text-zinc-900"><Num>{fmtNumber(data.total)}</Num></span> {fmtUnit(data.total, data.unit)} in the week of {data.weekLabel}
            {detail?.userName ? `, by ${detail.userName}` : ""}. This is every finished task that counted.
          </p>
          {data.description && <p className="mt-1 text-[13px] text-zinc-500">{data.description}</p>}
          <div className="-mx-5 mt-4 divide-y divide-zinc-100 border-t border-zinc-100">
            {data.tasks.length === 0 && <EmptyState icon="task_alt" title="Nothing has counted yet this week" body="Finish a task that counts toward this target, or press + to add work you've already done." compact />}
            {data.tasks.map((t, i) => {
              const row = (
                <>
                  <Avatar name={t.assignee.name} size="sm" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm text-zinc-900">{t.title ?? "A teammate's task"}</span>
                    <span className="block text-xs text-zinc-500">
                      {t.assignee.name}
                      {!data.teamName && t.team && ` · ${t.team}`} · {fmtDateTime(t.completedAt)}
                    </span>
                  </span>
                  <span className="text-sm font-medium tabular-nums text-zinc-900">+{fmtNumber(t.countValue)}</span>
                  {t.id && <Icon name="chevron_right" className="text-[18px] text-zinc-400" />}
                </>
              );
              return t.id ? (
                <button key={t.id} onClick={() => { closeMeasure(); openTask(t.id!); }} className="flex w-full items-center gap-3 px-5 py-2.5 text-left hover:bg-zinc-50">
                  {row}
                </button>
              ) : (
                <div key={i} className="flex items-center gap-3 px-5 py-2.5">{row}</div>
              );
            })}
          </div>
        </div>
      )}
    </Modal>
  );
}

type ComingResult = RouterOutputs["goals"]["history"]["coming"][number];

function Coming({ c, unit, onOpen }: { c: ComingResult; unit: string; onOpen: () => void }) {
  return (
    <div className="flex flex-wrap items-center gap-3 py-2">
      <Avatar name={c.assignee.name} size="sm" />
      <button disabled={!c.canOpen} onClick={onOpen} className="min-w-40 flex-1 text-left enabled:hover:underline">
        <span className="block truncate text-sm text-zinc-900">{c.title ?? "A teammate's result"}</span>
        <span className="block text-xs text-zinc-500">
          {[c.assignee.name, c.team, `started ${timeAgo(c.createdAt)}`].filter(Boolean).join(" · ")}
        </span>
      </button>
      {c.stuck && <Badge tone="red">Stuck</Badge>}
      <span className="text-sm tabular-nums text-zinc-600">
        +{fmtNumber(c.countValue)} {fmtUnit(c.countValue, unit)}
      </span>
    </div>
  );
}

/** Opens from any goal's number: what's coming, and everything that moved it. */
export function GoalHistoryDialog() {
  const { goalId, note, closeGoal } = useGoalUi();
  const openTask = useTaskUi((s) => s.openTask);
  const { data, isLoading, error } = trpc.goals.history.useQuery({ wigId: goalId ?? "" }, { enabled: Boolean(goalId) });
  useSeen(goalId && (data || error) ? `/dashboard?goal=${goalId}` : null);
  const [correcting, setCorrecting] = useState(false);
  const action = useAction();
  const confirmIt = trpc.goals.confirmNumber.useMutation({ onSuccess: () => action.onSuccess("Thanks. That's confirmed"), onError: action.onError });
  const working = data?.coming ?? [];
  const unchecked = data?.entries.filter((e) => e.needsCheck) ?? [];
  const settled = data?.entries.filter((e) => !e.needsCheck) ?? [];
  const recorded = data?.entries.reduce((sum, e) => sum + e.delta, 0) ?? 0;
  const before = data ? Math.round((data.currentValue - recorded) * 1e6) / 1e6 : 0;
  return (
    <Modal open={Boolean(goalId)} onClose={closeGoal} title={data?.title ?? "Goal"}>
      {isLoading && <PageLoading kind="rows" />}
      <ErrorNote error={error} />
      {data && (
        <div>
          {note && <p className="mb-4 whitespace-pre-line rounded-lg bg-zinc-50 px-3 py-2.5 text-[13px] text-zinc-600">{note}</p>}
          <p className="text-[13px] text-zinc-600">
            Now <span className="text-2xl font-semibold tabular-nums text-zinc-900"><Num>{fmtValue(data.currentValue, data.unit)}</Num></span>
          </p>
          {unchecked.length > 0 && (
            <section className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-4">
              <h3 className="text-sm font-semibold text-amber-900">
                {data.canConfirm ? `${data.from === data.to ? "It changed and is still at" : `It went from ${fmtValue(data.from, data.unit)} to`} ${fmtValue(data.to, data.unit)}. Is that right?` : "Not confirmed yet"}
              </h3>
              <div className="mt-1 divide-y divide-amber-200">
                {unchecked.map((e) => (
                  <div key={e.id} className="flex flex-wrap items-center gap-3 py-2.5">
                    <button disabled={!e.taskId} onClick={() => { closeGoal(); openTask(e.taskId!); }} className="min-w-40 flex-1 text-left enabled:hover:underline">
                      <span className="block text-sm text-zinc-900">{e.byHand ? "Number updated by hand" : (e.title ?? "A teammate's result")}</span>
                      <span className="block text-xs text-zinc-600">{[e.user?.name, e.team, e.note, !e.ready && "their Team Lead is asked first"].filter(Boolean).join(" · ")}</span>
                    </button>
                    <span className="text-sm font-medium tabular-nums text-zinc-900">
                      {e.delta > 0 ? "+" : "−"}
                      {fmtNumber(Math.abs(e.delta))}
                    </span>
                    {e.canSendBack && e.taskId && <SendBack taskId={e.taskId} />}
                  </div>
                ))}
              </div>
              {data.canConfirm && (
                <div className="mt-2 flex flex-wrap gap-1.5">
                  <Button size="sm" onClick={() => setCorrecting(true)}>
                    Type the right number
                  </Button>
                  <Button size="sm" variant="primary" loading={confirmIt.isPending} onClick={() => confirmIt.mutate({ id: goalId!, changes: unchecked.filter((e) => e.ready).map((e) => e.id) })}>
                    Yes, that&apos;s right
                  </Button>
                </div>
              )}
              {correcting && <UpdateValueForm open onClose={() => setCorrecting(false)} wig={{ id: goalId!, ...data }} />}
            </section>
          )}
          {working.length > 0 && (
            <section className="mt-5">
              <h3 className="text-sm font-semibold text-zinc-900">In the works</h3>
              {working.map((c) => (
                <Coming key={c.id} c={c} unit={data.unit} onOpen={() => { closeGoal(); openTask(c.id); }} />
              ))}
            </section>
          )}
          <h3 className="mt-5 text-sm font-semibold text-zinc-900">What has moved it</h3>
          <div className="-mx-5 mt-2 divide-y divide-zinc-100 border-t border-zinc-100">
            {settled.map((e) => {
              const row = (
                <>
                  {e.user ? <Avatar name={e.user.name} size="sm" /> : <Icon name="edit" className="text-[20px] text-zinc-400" />}
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm text-zinc-900">{e.byHand ? "Number updated by hand" : (e.title ?? "A teammate's task")}</span>
                    <span className="block text-xs text-zinc-500">{[e.user?.name, e.team, fmtDateTime(e.createdAt), e.checkedBy && e.checkedBy !== e.user?.name && `confirmed by ${e.checkedBy}`].filter(Boolean).join(" · ")}</span>
                  </span>
                  <span className="text-sm font-medium tabular-nums text-zinc-900">
                    {e.delta > 0 ? "+" : "−"}
                    {fmtNumber(Math.abs(e.delta))}
                  </span>
                  {e.taskId && <Icon name="chevron_right" className="text-[18px] text-zinc-400" />}
                </>
              );
              return e.taskId ? (
                <button key={e.id} onClick={() => { closeGoal(); openTask(e.taskId!); }} className="flex w-full items-center gap-3 px-5 py-2.5 text-left hover:bg-zinc-50">
                  {row}
                </button>
              ) : (
                <div key={e.id} className="flex items-center gap-3 px-5 py-2.5">{row}</div>
              );
            })}
            <p className="flex justify-between px-5 py-2.5 text-[13px] text-zinc-600">
              <span>{data.entries.length ? "Before that" : "Nothing has moved it yet"}</span>
              <span className="tabular-nums">{fmtValue(before, data.unit)}</span>
            </p>
          </div>
        </div>
      )}
    </Modal>
  );
}

/** One weekly target on one line: name, how far, bar. */
export function TargetLine({ name, note, actual, target, unit, health }: { name: string; note?: React.ReactNode; actual: number; target: number; unit: string; health: Health }) {
  return (
    <span className="block min-w-0 flex-1">
      <span className="flex items-baseline justify-between gap-3 text-sm">
        <span className="truncate font-medium text-zinc-900">{name}</span>
        <span className="shrink-0 tabular-nums text-zinc-600">
          <span className="font-semibold text-zinc-900"><Num>{fmtNumber(actual)}</Num></span> of {fmtNumber(target)} {unit}
        </span>
      </span>
      <Progress value={target ? actual / target : 0} health={health} thin className="mt-1.5" />
      <span className="mt-1.5 flex items-center justify-between gap-3 text-xs text-zinc-500">
        <span className="truncate">{note}</span>
        <Badge tone={actual >= target && target > 0 ? "green" : HEALTH_META[health].tone}>{actual >= target && target > 0 ? "Target hit" : HEALTH_META[health].label}</Badge>
      </span>
    </span>
  );
}
