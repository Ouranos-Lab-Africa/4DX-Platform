"use client";

import { useState } from "react";
import { trpc } from "../trpc";
import { useAction, useMeasureUi, useTaskUi } from "../app-state";
import { fmtDateTime, fmtNumber, fmtUnit, HEALTH_META } from "../format";
import type { Health } from "../types";
import { Avatar, Button, EmptyState, ErrorNote, Field, Icon, IconButton, Input, Modal, PageLoading, Progress } from "../ui";

/** Record work done without a task. Creates a completed, linked task. */
export function LogButton({ leadMeasureId, name, unit, iconOnly }: { leadMeasureId: string; name: string; unit: string; iconOnly?: boolean }) {
  const [open, setOpen] = useState(false);
  const [amount, setAmount] = useState("1");
  const [note, setNote] = useState("");
  const action = useAction();
  const log = trpc.tasks.quickLog.useMutation({
    onSuccess: () => {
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
          {`Add ${unit} I've done`}
        </Button>
      )}
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title={`Add to ${name}`}
        footer={
          <>
            <Button onClick={() => setOpen(false)}>Cancel</Button>
            <Button variant="primary" loading={log.isPending} disabled={!(Number(amount) > 0)} onClick={() => log.mutate({ leadMeasureId, amount: Number(amount), note: note.trim() || undefined })}>
              Add {amount} {fmtUnit(Number(amount), unit)}
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <p className="text-[13px] text-zinc-600">For work you've already done that wasn't on your task list.</p>
          <Field label={`How many ${unit}?`}>
            <Input autoFocus type="number" min="0.1" step="any" value={amount} onChange={(e) => setAmount(e.target.value)} className="max-w-32" />
          </Field>
          <Field label="What was it? (optional)">
            <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Calls to the Ikeja leads" />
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
      {isLoading && <PageLoading />}
      <ErrorNote error={error} />
      {data && (
        <div>
          <p className="text-[13px] text-zinc-600">
            <span className="text-2xl font-semibold tabular-nums text-zinc-900">{fmtNumber(data.total)}</span> {fmtUnit(data.total, data.unit)} in the week of {data.weekLabel}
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

/** One weekly target on one line: name, how far, bar. */
export function TargetLine({ name, note, actual, target, unit, health }: { name: string; note?: React.ReactNode; actual: number; target: number; unit: string; health: Health }) {
  return (
    <span className="block min-w-0 flex-1">
      <span className="flex items-baseline justify-between gap-3 text-sm">
        <span className="truncate font-medium text-zinc-900">{name}</span>
        <span className="shrink-0 tabular-nums text-zinc-600">
          <span className="font-semibold text-zinc-900">{fmtNumber(actual)}</span> of {fmtNumber(target)} {unit}
        </span>
      </span>
      <Progress value={target ? actual / target : 0} health={health} thin className="mt-1.5" />
      <span className="mt-1 flex justify-between gap-3 text-xs text-zinc-500">
        <span className="truncate">{note}</span>
        <span className="shrink-0">{actual >= target && target > 0 ? "Target hit" : HEALTH_META[health].label}</span>
      </span>
    </span>
  );
}
