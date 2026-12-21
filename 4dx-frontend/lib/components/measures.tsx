"use client";

import { useState } from "react";
import { trpc } from "../trpc";
import { useAction } from "../app-state";
import { fmtNumber, HEALTH_META } from "../format";
import type { Health } from "../types";
import { Button, Field, Input, Modal, Progress } from "../ui";

/** "+ Log" — record work done without a task. Creates a completed, linked task. */
export function LogButton({ leadMeasureId, name, unit, size = "sm" }: { leadMeasureId: string; name: string; unit: string; size?: "sm" | "md" }) {
  const [open, setOpen] = useState(false);
  const [amount, setAmount] = useState("1");
  const [note, setNote] = useState("");
  const action = useAction();
  const log = trpc.tasks.quickLog.useMutation({
    onSuccess: () => {
      action.onSuccess(`Logged ${amount} ${unit}`);
      setOpen(false);
      setAmount("1");
      setNote("");
    },
    onError: action.onError,
  });
  return (
    <>
      <Button size={size} variant="secondary" icon="add" onClick={() => setOpen(true)}>
        Log
      </Button>
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title={`Log ${name}`}
        footer={
          <>
            <Button onClick={() => setOpen(false)}>Cancel</Button>
            <Button variant="primary" loading={log.isPending} disabled={!(Number(amount) > 0)} onClick={() => log.mutate({ leadMeasureId, amount: Number(amount), note: note.trim() || undefined })}>
              Log {amount} {unit}
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <p className="text-[13px] text-zinc-600">For work you've already done that wasn't a task. It counts toward this week straight away.</p>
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

export function MeasureNumbers({ actual, target, unit, health }: { actual: number; target: number; unit: string; health: Health }) {
  return (
    <div>
      <div className="flex items-baseline gap-1.5">
        <span className="text-2xl font-semibold tabular-nums text-zinc-900">{fmtNumber(actual)}</span>
        <span className="text-sm text-zinc-500">
          / {fmtNumber(target)} {unit}
        </span>
      </div>
      <Progress value={target ? actual / target : 0} health={health} className="mt-2" />
      <p className="mt-1.5 text-xs text-zinc-500">{HEALTH_META[health].label}</p>
    </div>
  );
}
