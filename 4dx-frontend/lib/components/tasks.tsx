"use client";

import { useEffect, useMemo, useState } from "react";
import { showChange, trpc, wasHeld } from "../trpc";
import { WaitingMark } from "../offline/ui";
import { useAction, useMe, useSeen, useTaskUi } from "../app-state";
import { HelpButton } from "../help/tour";
import { dueLabel, fmtDate, fmtDateTime, fmtNumber, fmtUnit, ORG_ROLE_LABEL, STATUS_META, TEAM_ROLE_LABEL, timeAgo, isLate, isStuck } from "../format";
import { findPeople } from "../people";
import type { Person, TaskDetail, TaskItem } from "../types";
import {
  ask,
  askToLeave,
  Avatar,
  Badge,
  Button,
  cn,
  Drawer,
  EmptyState,
  ErrorNote,
  Field,
  Icon,
  IconButton,
  Input,
  Menu,
  MenuItem,
  Modal,
  PageLoading,
  Select,
  Spinner,
  Textarea,
  toast,
} from "../ui";
import { calm, Glide, pourLeft, PouredTick } from "../motion";

// ─── Helpers ────────────────────────────────────────────────────────────────

/** "2026-12-21" → end of that day, local time (a task due today isn't overdue until tonight). */
function dateInputToDeadline(value: string) {
  return value ? new Date(`${value}T23:59:00`) : null;
}

const REPEATS = { WORKDAY: "Every work day", WEEK: "Every week", MONTH: "Every month" } as const;
type Repeat = keyof typeof REPEATS | "";

function RepeatField({ value, onChange, tour }: { value: Repeat; onChange: (v: Repeat) => void; tour?: string }) {
  return (
    <Field label="Does it repeat?" tour={tour} hint={value ? "When this one is done, the next one goes on the list." : undefined}>
      <Select value={value} onChange={(e) => onChange(e.target.value as Repeat)}>
        <option value="">No, just once</option>
        {Object.entries(REPEATS).map(([k, label]) => (
          <option key={k} value={k}>
            {label}
          </option>
        ))}
      </Select>
    </Field>
  );
}
const NEEDS_DATE = "Pick a date first, so 4DX knows when it's due next.";

function deadlineToDateInput(date: Date | string | null | undefined) {
  if (!date) return "";
  const d = new Date(date);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function personSubtitle(p: Person) {
  if (p.orgRole !== "MEMBER") return ORG_ROLE_LABEL[p.orgRole];
  if (p.teams.length === 0) return "No team";
  return p.teams.map((t) => (t.role === "MEMBER" ? t.name : `${TEAM_ROLE_LABEL[t.role]}, ${t.name}`)).join(" · ");
}

// ─── Task row ───────────────────────────────────────────────────────────────

export function TaskRow({
  task,
  showAssignee = false,
  showCreator = false,
  approval = false,
}: {
  task: TaskItem;
  showAssignee?: boolean;
  showCreator?: boolean;
  approval?: boolean;
}) {
  const { data: me } = useMe();
  const openTask = useTaskUi((s) => s.openTask);
  const action = useAction();
  const setStatus = trpc.tasks.setStatus.useMutation({
    trpc: { context: { later: true } },
    onSuccess: (_, input) => {
      setTimeout(() => {
        if (!wasHeld()) showChange("tasks.setStatus", input);
        action.onSuccess();
      }, pourLeft(pouredAt));
    },
    onError: (e) => {
      setPouredAt(null);
      action.onError(e);
    },
  });
  const approve = trpc.tasks.approve.useMutation({ onSuccess: () => action.onSuccess("Approved — it's on their list now"), onError: action.onError });
  const [declining, setDeclining] = useState(false);
  const [closing, setClosing] = useState(false);
  /** When the circle was pressed. The row stays until it has filled up. */
  const [pouredAt, setPouredAt] = useState<number | null>(null);

  const mine = task.assigneeId === me?.id;
  const subTotal = task.subTasks.length;
  const subDone = task.subTasks.filter((s) => s.status === "DONE").length;
  const live = !["AWAITING_APPROVAL", "DECLINED"].includes(task.status);
  // A result with steps can be closed once they're done; other parents finish by themselves.
  const canTick = mine && live && (task.wig ? subDone === subTotal || task.status === "DONE" : subTotal === 0);
  if (pouredAt !== null && task.status === "DONE") setPouredAt(null);
  const pouring = pouredAt !== null && task.status !== "DONE";
  const done = task.status === "DONE" || pouring;
  const due = dueLabel(task.deadline, task.status === "DONE");
  const meta = STATUS_META[task.status];
  const trouble = !pouring && (isStuck(task) || isLate(task));

  return (
    <div id={`task-${task.id}`} className={cn("group flex items-start gap-3 px-4 py-3", trouble ? "bg-red-50 shadow-[inset_3px_0_0_var(--color-red-500)] hover:bg-red-100/70" : "hover:bg-zinc-50/80")}>
      <button
        disabled={!canTick || setStatus.isPending || pouring}
        onClick={() => {
          if (task.wig && !done) return setClosing(true);
          setPouredAt(done ? null : Date.now());
          setStatus.mutate({ id: task.id, status: done ? "TODO" : "DONE" });
        }}
        aria-label={done ? "Mark as not done" : "Mark as done"}
        title={canTick ? (done ? "Mark as not done" : "Mark as done") : mine && live && subTotal > 0 ? "Finishes by itself when all its smaller tasks are done" : meta.label}
        className={cn(
          "mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full",
          canTick ? "hover:text-emerald-600" : "cursor-default",
          ["TODO", "DECLINED"].includes(task.status) && (canTick ? "text-zinc-500" : "text-zinc-300"),
          done && "text-emerald-600",
          task.status === "BLOCKED" && "text-red-600",
          task.status === "IN_PROGRESS" && "text-sky-600",
          task.status === "AWAITING_APPROVAL" && "text-amber-600",
        )}
      >
        {pouring ? <PouredTick /> : setStatus.isPending ? <Spinner /> : <Icon name={canTick && !done && task.status === "TODO" ? "radio_button_unchecked" : meta.icon} filled={done} className="text-[22px]" />}
      </button>

      <button className="min-w-0 flex-1 text-left" onClick={() => openTask(task.id)}>
        <div className={cn("text-sm font-medium text-zinc-900", done && "text-zinc-500 line-through decoration-zinc-300")}>{task.title}</div>
        <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-zinc-500">
          {showAssignee && (
            <span className="inline-flex items-center gap-1">
              <Avatar name={task.assignee.name} size="sm" />
              {mine ? "You" : task.assignee.name}
            </span>
          )}
          {showCreator && task.createdById !== task.assigneeId && <span>from {task.createdBy.id === me?.id ? "you" : task.createdBy.name}</span>}
          {!["TODO", "IN_PROGRESS", "DONE"].includes(task.status) && (
            <Badge tone={meta.tone}>
              {meta.label}
              {task.helpRequests.length > 0 && `, asked ${task.helpRequests.map((h) => (h.helper.id === me?.id ? "you" : h.helper.name.split(" ")[0])).join(", ")}`}
            </Badge>
          )}
          {due && <Badge tone={due.tone}>{due.text}</Badge>}
          {task.repeat && (
            <span className="inline-flex items-center gap-1">
              <Icon name="repeat" className="text-[14px]" />
              {REPEATS[task.repeat]}
            </span>
          )}
          {task.leadMeasure && (
            <span title={`Finishing this adds ${fmtNumber(task.countValue)} to “${task.leadMeasure.name}”`}>
              +{fmtNumber(task.countValue)} {fmtUnit(task.countValue, task.leadMeasure.unit)}
            </span>
          )}
          {task.wig && (
            <span title={`A result for the goal “${task.wig.title}”`} className="inline-flex items-center gap-1 font-medium text-zinc-700">
              <Icon name="flag" className="text-[14px]" />
              {task.outcome === "LOST" ? "Didn't happen" : `+${fmtNumber(task.countValue)} ${fmtUnit(task.countValue, task.wig.unit)}`}
              {task.outcome === "CLAIMED" && <Badge tone="amber">Not confirmed yet</Badge>}
            </span>
          )}
          {subTotal > 0 && (
            <span>
              {subDone} of {subTotal} parts done
            </span>
          )}
          {task._count.comments > 0 && (
            <span className="inline-flex items-center gap-1">
              <Icon name="chat_bubble" className="text-[13px]" />
              {task._count.comments}
            </span>
          )}
          <WaitingMark taskId={task.id} />
          {task.parentTask && <span className="truncate">part of {task.parentTask.title}</span>}
        </div>
        {task.status === "DECLINED" && task.declineReason && <p className="mt-1 text-xs text-zinc-500">Declined: “{task.declineReason}”</p>}
      </button>

      {task.wig && closing && <ResultDialog task={task} open onClose={() => setClosing(false)} />}
      {approval && (
        <div className="flex shrink-0 gap-1.5">
          <Button size="sm" variant="secondary" onClick={() => setDeclining(true)}>
            Decline
          </Button>
          <Button size="sm" variant="primary" loading={approve.isPending} onClick={() => approve.mutate({ id: task.id })}>
            Approve
          </Button>
          <DeclineDialog open={declining} taskId={task.id} onClose={() => setDeclining(false)} />
        </div>
      )}
    </div>
  );
}

export function TaskList({ tasks, empty, ...rowProps }: { tasks: TaskItem[]; empty?: React.ReactNode } & Omit<Parameters<typeof TaskRow>[0], "task">) {
  if (tasks.length === 0) return <>{empty ?? null}</>;
  return (
    <div className="divide-y divide-zinc-100">
      {tasks.map((t) => (
        <TaskRow key={t.id} task={t} {...rowProps} />
      ))}
    </div>
  );
}

function DeclineDialog({ open, taskId, onClose }: { open: boolean; taskId: string; onClose: () => void }) {
  const [reason, setReason] = useState("");
  const action = useAction();
  const decline = trpc.tasks.decline.useMutation({
    onSuccess: () => {
      action.onSuccess("Declined — they've been told why");
      onClose();
    },
    onError: action.onError,
  });
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Decline this task"
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" why={!reason.trim() && "Say why first. They'll want to know."} loading={decline.isPending} onClick={() => decline.mutate({ id: taskId, reason })}>
            Decline
          </Button>
        </>
      }
    >
      <Field label="Why?" hint="The person who sent it will see this.">
        <Textarea autoFocus value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. She has too much to do this week" />
      </Field>
    </Modal>
  );
}

// ─── Results ("did you get it?") ────────────────────────────────────────────

type ResultTask = { id: string; title: string; countValue: number; wig: { id: string; title: string; unit: string } | null };

/** Closing a task that stands for a result means saying how it turned out. */
function ResultDialog({ task, open, onClose, won: startWon = true }: { task: ResultTask; open: boolean; onClose: () => void; won?: boolean }) {
  const [won, setWon] = useState(startWon);
  const [amount, setAmount] = useState(String(task.countValue));
  const [note, setNote] = useState("");
  const action = useAction();
  useEffect(() => {
    if (!open) return;
    setWon(startWon);
    setAmount(String(task.countValue));
    setNote("");
  }, [open, startWon, task.countValue]);
  const save = trpc.tasks.setStatus.useMutation({
    onSuccess: (t) => {
      action.onSuccess(t.outcome === "LOST" ? "Closed. The goal hasn't changed" : "Well done! The goal has moved");
      onClose();
    },
    onError: action.onError,
  });
  if (!task.wig) return null;
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Did it happen?"
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" loading={save.isPending} why={won && !(Number(amount) > 0) && "Type how many. It has to be more than 0."} onClick={() => save.mutate({ id: task.id, status: "DONE", result: { won, amount: won ? Number(amount) : undefined, note: note.trim() || undefined } })}>
            {won ? "Yes, we got it" : "Close it"}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <p className="text-sm font-medium text-zinc-900">{task.title}</p>
        <div className="relative isolate grid grid-cols-2 gap-2">
          <Glide on={String(won)} className="-z-10 rounded-lg border border-zinc-900 bg-zinc-50" />
          {[
            { v: true, label: "Yes, we got it" },
            { v: false, label: "No, it didn't happen" },
          ].map((o) => (
            <button key={o.label} type="button" aria-pressed={won === o.v} data-on={won === o.v || undefined} onClick={() => setWon(o.v)} className={cn("rounded-lg border px-3 py-2.5 text-sm font-medium", won === o.v ? "border-transparent text-zinc-900" : "border-zinc-200 text-zinc-600 hover:border-zinc-400")}>
              {won === o.v && <Icon name="check" className="-mt-0.5 mr-1 align-middle text-[17px]" />}
              {o.label}
            </button>
          ))}
        </div>
        {won && (
          <Field label={`How many ${task.wig.unit}?`}>
            <Input type="number" min="0.1" step="any" value={amount} onChange={(e) => setAmount(e.target.value)} className="w-28" />
          </Field>
        )}
        <Field label={won ? "What shows it? (optional)" : "What happened? (optional)"}>
          <Textarea value={note} onChange={(e) => setNote(e.target.value)} rows={2} placeholder={won ? "e.g. It went live on 22 December" : "e.g. They chose another supplier"} />
        </Field>
        <p className="max-w-[65ch] text-[13px] text-zinc-600">{won ? `“${task.wig.title}” moves right away, and whoever runs it is asked if that's right.` : `This closes the task. “${task.wig.title}” won't change.`}</p>
      </div>
    </Modal>
  );
}

/** Takes one result off a goal's number and puts the task back on that person's list. */
export function SendBack({ taskId, onDone }: { taskId: string; onDone?: () => void }) {
  const [asking, setAsking] = useState(false);
  const [note, setNote] = useState("");
  const action = useAction();
  const send = trpc.tasks.sendBack.useMutation({
    onSuccess: () => {
      action.onSuccess("Sent back. The number has gone back too");
      setAsking(false);
      setNote("");
      onDone?.();
    },
    onError: action.onError,
  });
  return (
    <>
      <Button size="sm" onClick={() => setAsking(true)}>
        Not true
      </Button>
      <Modal
        open={asking}
        onClose={() => setAsking(false)}
        title="Not there yet?"
        footer={
          <>
            <Button onClick={() => setAsking(false)}>Cancel</Button>
            <Button variant="primary" loading={send.isPending} onClick={() => send.mutate({ id: taskId, note: note.trim() || undefined })}>
              Send it back
            </Button>
          </>
        }
      >
        <Field label="What's missing? (optional)" hint="It stops counting, and the task goes back on their list with this as a comment.">
          <Textarea autoFocus value={note} onChange={(e) => setNote(e.target.value)} rows={3} placeholder="e.g. The bank hasn't tested it yet" />
        </Field>
      </Modal>
    </>
  );
}

/** The same question as on the goal, asked about a single task. */
function ConfirmResult({ taskId }: { taskId: string }) {
  const action = useAction();
  const yes = trpc.tasks.confirmResult.useMutation({ onSuccess: () => action.onSuccess("Thanks. That's confirmed"), onError: action.onError });
  return (
    <span className="flex gap-1.5">
      <SendBack taskId={taskId} />
      <Button size="sm" variant="primary" loading={yes.isPending} onClick={() => yes.mutate({ id: taskId })}>
        Yes, that&apos;s right
      </Button>
    </span>
  );
}

// ─── Quick add (for yourself) ───────────────────────────────────────────────

export function QuickAdd({ placeholder = "Add a task and press Enter" }: { placeholder?: string }) {
  const [title, setTitle] = useState("");
  const action = useAction();
  const openNewTask = useTaskUi((s) => s.openNewTask);
  const create = trpc.tasks.create.useMutation({
    onSuccess: () => action.onSuccess(),
    onError: (e, input) => {
      setTitle((now) => now || input.title);
      action.onError(e);
    },
  });
  return (
    <form
      data-tour="quick-add"
      className="flex items-center gap-2 border-b border-zinc-100 px-4 py-2.5"
      onSubmit={(e) => {
        e.preventDefault();
        if (!title.trim()) return;
        create.mutate({ title: title.trim() });
        setTitle("");
      }}
    >
      <Icon name="add" className="text-[22px] text-zinc-400" />
      <input
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        placeholder={placeholder}
        className="h-8 min-w-0 flex-1 bg-transparent text-sm placeholder:text-zinc-400 focus:outline-none"
      />
      {create.isPending ? <Spinner /> : null}
      <button type="button" onClick={() => openNewTask({})} className="-m-2 whitespace-nowrap p-2 text-xs font-medium text-zinc-500 hover:text-zinc-900">
        More options
      </button>
    </form>
  );
}

// ─── Person picker ──────────────────────────────────────────────────────────

export function PersonPicker({
  mode,
  value,
  onChange,
  exclude,
}: {
  mode: "assign" | "help";
  value: string | null;
  onChange: (id: string) => void;
  exclude?: string[];
}) {
  const { data, isLoading } = trpc.people.list.useQuery(undefined, { staleTime: 60_000 });
  const { data: me } = useMe();
  const [query, setQuery] = useState("");

  const people = useMemo(() => {
    const list = (data?.people ?? []).filter((p) => (mode === "assign" ? p.assign !== null : p.id !== me?.id) && !exclude?.includes(p.id));
    return [...findPeople(list, query)].sort((a, b) => (a.assign === "SELF" ? -1 : b.assign === "SELF" ? 1 : 0));
  }, [data, mode, me, query, exclude]);

  if (isLoading) return <PageLoading kind="rows" />;

  return (
    <div className="rounded-lg border border-zinc-300">
      <div className="flex items-center gap-2 border-b border-zinc-200 px-3">
        <Icon name="search" className="text-[18px] text-zinc-400" />
        <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search people" className="h-9 flex-1 bg-transparent text-sm focus:outline-none" />
      </div>
      <div className="max-h-52 overflow-y-auto py-1">
        {people.length === 0 && <p className="px-3 py-3 text-[13px] text-zinc-500">Nobody matches.</p>}
        {people.map((p) => (
          <button
            type="button"
            key={p.id}
            onClick={() => onChange(p.id)}
            className={cn("flex w-full items-center gap-2.5 px-3 py-1.5 text-left hover:bg-zinc-50", value === p.id && "bg-zinc-100")}
          >
            <Avatar name={p.name} size="sm" />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm text-zinc-900">{p.assign === "SELF" ? `${p.name} (you)` : p.name}</span>
              <span className="block truncate text-xs text-zinc-500">{personSubtitle(p)}</span>
            </span>
            {mode === "assign" && p.assign === "APPROVAL" && <Badge tone="amber">needs approval</Badge>}
            {value === p.id && <Icon name="check" className="text-[18px] text-zinc-900" />}
          </button>
        ))}
      </div>
    </div>
  );
}

// ─── Deadline ───────────────────────────────────────────────────────────────

const toInput = (d: Date) => deadlineToDateInput(d);

function DeadlinePicker({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const today = new Date();
  const plus = (n: number) => new Date(today.getFullYear(), today.getMonth(), today.getDate() + n);
  const toFriday = (5 - today.getDay() + 7) % 7;
  const choices = [
    { label: "No date", v: "" },
    { label: "Today", v: toInput(today) },
    { label: "Tomorrow", v: toInput(plus(1)) },
    ...(toFriday > 1 ? [{ label: "Friday", v: toInput(plus(toFriday)) }] : [{ label: "In a week", v: toInput(plus(7)) }]),
  ];
  return (
    <div className="relative isolate flex flex-wrap items-center gap-2">
      <Glide on={value} className="-z-10 rounded-lg bg-zinc-900" />
      {choices.map((c) => (
        <button
          key={c.label}
          type="button"
          aria-pressed={value === c.v}
          data-on={value === c.v || undefined}
          onClick={() => onChange(c.v)}
          className={cn("h-10 rounded-lg border px-2.5 text-sm transition-colors", value === c.v ? "border-transparent text-white" : "border-zinc-300 text-zinc-700 hover:border-zinc-500")}
        >
          {c.label}
        </button>
      ))}
      <Input type="date" aria-label="Pick a date" value={value} onChange={(e) => onChange(e.target.value)} className="w-auto" />
    </div>
  );
}

// ─── "What does it count toward?" ───────────────────────────────────────────

/** A task counts toward one weekly target ("lm:<id>") or one goal ("goal:<id>"), or nothing. */
function useCountsFor(assigneeId: string | null, value: string, enabled: boolean) {
  const input = { assigneeId: assigneeId ?? undefined };
  const targets = trpc.tasks.linkableLeadMeasures.useQuery(input, { enabled });
  const goals = trpc.tasks.linkableGoals.useQuery(input, { enabled });
  const [kind, id] = value ? [value.slice(0, value.indexOf(":")), value.slice(value.indexOf(":") + 1)] : ["", ""];
  const chosen = kind === "goal" ? goals.data?.find((g) => g.id === id) : targets.data?.find((l) => l.id === id);
  return {
    ready: Boolean(targets.data && goals.data),
    targets: targets.data ?? [],
    goals: goals.data ?? [],
    chosen: chosen ? { unit: chosen.unit, isGoal: kind === "goal" } : null,
    ids: { leadMeasureId: kind === "lm" ? id : null, wigId: kind === "goal" ? id : null },
  };
}

function CountsForFields({ link, value, onChange, amount, onAmount }: { link: ReturnType<typeof useCountsFor>; value: string; onChange: (v: string) => void; amount: string; onAmount: (v: string) => void }) {
  const groups = useMemo(() => {
    const map = new Map<string, { label: string; items: typeof link.targets }>();
    for (const l of link.targets) {
      if (!map.has(l.wig.id)) map.set(l.wig.id, { label: `Weekly targets: ${l.wig.team?.name ?? "Company"}, ${l.wig.title}`, items: [] });
      map.get(l.wig.id)!.items.push(l);
    }
    return [...map.values()];
  }, [link]);
  const nothing = link.ready && link.targets.length + link.goals.length === 0;
  return (
    <div className="flex flex-wrap items-start gap-3">
      <Field
        label="What does it count toward?"
        className="min-w-56 flex-1"
        hint={nothing ? "There are no targets or goals for this person yet." : link.chosen?.isGoal ? "It can take weeks or months. The goal moves when they say it happened, and then someone confirms the number." : undefined}
      >
        <Select value={value} onChange={(e) => onChange(e.target.value)} disabled={nothing}>
          <option value="">Nothing, just a task</option>
          {link.goals.length > 0 && (
            <optgroup label="A result for a goal">
              {link.goals.map((g) => (
                <option key={g.id} value={`goal:${g.id}`}>
                  {g.title} ({g.unit})
                </option>
              ))}
            </optgroup>
          )}
          {groups.map((g) => (
            <optgroup key={g.label} label={g.label}>
              {g.items.map((l) => (
                <option key={l.id} value={`lm:${l.id}`}>
                  {l.name}
                </option>
              ))}
            </optgroup>
          ))}
        </Select>
      </Field>
      {link.chosen && (
        <Field label={`How many ${link.chosen.unit}?`}>
          <Input type="number" min="0.1" step="any" value={amount} onChange={(e) => onAmount(e.target.value)} className="w-28" />
        </Field>
      )}
    </div>
  );
}

// ─── New task dialog ────────────────────────────────────────────────────────

export function NewTaskDialog() {
  const { newTask, closeNewTask, openTask } = useTaskUi();
  const { data: me } = useMe();
  const { data: peopleData } = trpc.people.list.useQuery(undefined, { staleTime: 60_000, enabled: Boolean(newTask) });
  const action = useAction();

  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [assigneeId, setAssigneeId] = useState<string | null>(null);
  const [deadline, setDeadline] = useState("");
  const [countsFor, setCountsFor] = useState("");
  const [countValue, setCountValue] = useState("1");
  const [picking, setPicking] = useState(false);
  const [showDescription, setShowDescription] = useState(false);
  const [showTarget, setShowTarget] = useState(false);
  const [repeat, setRepeat] = useState<Repeat>("");
  const [showRepeat, setShowRepeat] = useState(false);

  useEffect(() => {
    if (!newTask) return;
    setTitle("");
    setDescription("");
    setDeadline("");
    setAssigneeId(newTask.assigneeId ?? me?.id ?? null);
    setCountsFor(newTask.wigId ? `goal:${newTask.wigId}` : newTask.leadMeasureId ? `lm:${newTask.leadMeasureId}` : "");
    setCountValue("1");
    setPicking(false);
    setShowDescription(false);
    setShowTarget(Boolean(newTask.leadMeasureId || newTask.wigId));
    setRepeat("");
    setShowRepeat(false);
  }, [newTask, me?.id]);

  const canAssignOthers = (peopleData?.people ?? []).some((p) => p.assign === "DIRECT" || p.assign === "APPROVAL");
  const assignee = peopleData?.people.find((p) => p.id === assigneeId);
  const link = useCountsFor(assigneeId, countsFor, Boolean(newTask && assigneeId));

  // Someone else may not have the target that was picked.
  useEffect(() => {
    if (countsFor && link.ready && !link.chosen) setCountsFor("");
  }, [countsFor, link.ready, link.chosen]);

  const create = trpc.tasks.create.useMutation({
    onSuccess: (task) => {
      const msg =
        task.status === "AWAITING_APPROVAL"
          ? `Sent — ${task.assignee.name}'s lead needs to approve it`
          : task.assigneeId === me?.id
            ? "Task added"
            : `Task given to ${task.assignee.name}`;
      action.onSuccess(msg);
      closeNewTask();
      if (newTask?.parentTaskId) openTask(newTask.parentTaskId);
    },
    onError: action.onError,
  });

  // A result for a goal happens once, and a smaller task comes back with its big one.
  const mayRepeat = !newTask?.parentTaskId && !link.chosen?.isGoal;
  const repeats = mayRepeat && showRepeat ? repeat : "";
  const missing = !title.trim() ? "Say what needs to be done first." : !assigneeId ? "Pick who should do it first." : repeats && !deadline && NEEDS_DATE;

  const submit = () =>
    create.mutate({
      title: title.trim(),
      description: description.trim() || null,
      assigneeId: assigneeId ?? undefined,
      deadline: dateInputToDeadline(deadline),
      ...link.ids,
      countValue: countsFor ? Number(countValue) || 1 : undefined,
      parentTaskId: newTask?.parentTaskId,
      repeat: repeats || null,
    });

  return (
    <Modal
      open={Boolean(newTask)}
      onClose={closeNewTask}
      title={newTask?.parentTaskId ? "Add a smaller task" : "New task"}
      help={<HelpButton tour="newTask" />}
      footer={
        <>
          <Button onClick={closeNewTask}>Cancel</Button>
          <Button variant="primary" why={missing} loading={create.isPending} onClick={submit}>
            {assignee?.assign === "APPROVAL" ? "Send for approval" : assigneeId === me?.id ? "Add task" : "Give task"}
          </Button>
        </>
      }
    >
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (!missing) submit();
        }}
      >
        {newTask?.parentTitle && (
          <p className="rounded-lg bg-zinc-50 px-3 py-2 text-[13px] text-zinc-600">
            Part of <span className="font-medium text-zinc-900">{newTask.parentTitle}</span>. 
          </p>
        )}
        <Field label="What needs to be done?" tour="nt-title">
          <Input autoFocus value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Draw the network map" />
        </Field>

        {canAssignOthers && (
          <div data-tour="nt-assign">
            <span className="mb-1.5 block text-[13px] font-medium text-zinc-800">Who will do it?</span>
            {picking ? (
              <PersonPicker
                mode="assign"
                value={assigneeId}
                onChange={(id) => {
                  setAssigneeId(id);
                  setPicking(false);
                }}
              />
            ) : (
              <button type="button" onClick={() => setPicking(true)} className="flex h-11 w-full items-center gap-2.5 rounded-lg border border-zinc-300 px-3 text-left text-sm hover:border-zinc-500">
                {assignee ? (
                  <>
                    <Avatar name={assignee.name} size="sm" />
                    <span className="flex-1 truncate text-zinc-900">{assignee.id === me?.id ? `${assignee.name} (you)` : assignee.name}</span>
                  </>
                ) : (
                  <span className="flex-1 text-zinc-500">Choose a person</span>
                )}
                <span className="text-[13px] font-medium text-zinc-500">Change</span>
              </button>
            )}
            {!picking && assignee?.assign === "APPROVAL" && <span className="mt-1 block text-xs text-amber-800">{assignee.name.split(" ")[0]} is on another team, so their Lead or Deputy approves it first.</span>}
          </div>
        )}

        <div data-tour="nt-deadline">
          <span className="mb-1.5 block text-[13px] font-medium text-zinc-800">By when?</span>
          <DeadlinePicker value={deadline} onChange={setDeadline} />
        </div>

        {mayRepeat && showRepeat && <RepeatField value={repeat} onChange={setRepeat} />}
        {showDescription && (
          <Field label="Instructions" hint="Links, details, what “done” looks like.">
            <Textarea autoFocus value={description} onChange={(e) => setDescription(e.target.value)} rows={4} />
          </Field>
        )}
        {showTarget && (
          <CountsForFields link={link} value={countsFor} onChange={setCountsFor} amount={countValue} onAmount={setCountValue} />
        )}
        {(!showDescription || !showTarget || (mayRepeat && !showRepeat)) && (
          <div data-tour="nt-more" className="flex flex-wrap gap-2">
            {!showDescription && (
              <Button size="sm" variant="ghost" icon="add" onClick={() => setShowDescription(true)}>
                Instructions
              </Button>
            )}
            {mayRepeat && !showRepeat && (
              <Button
                size="sm"
                variant="ghost"
                icon="add"
                onClick={() => {
                  setRepeat("WEEK");
                  setShowRepeat(true);
                }}
              >
                Repeat
              </Button>
            )}
            {!showTarget && (
              <Button size="sm" variant="ghost" icon="add" onClick={() => setShowTarget(true)}>
                Count toward a target or goal
              </Button>
            )}
          </div>
        )}
        <ErrorNote error={create.error} />
        <button type="submit" className="hidden" />
      </form>
    </Modal>
  );
}

// ─── Task drawer ────────────────────────────────────────────────────────────

export function TaskDrawer() {
  const { taskId, closeTask, openTask, openNewTask } = useTaskUi();
  const { data: me } = useMe();
  const action = useAction();
  const { data: task, error } = trpc.tasks.get.useQuery({ id: taskId ?? "" }, { enabled: Boolean(taskId), refetchInterval: 15_000 });
  useSeen(taskId && (task || error) ? `/dashboard?task=${taskId}` : null);

  const [helpOpen, setHelpOpen] = useState(false);
  const [closing, setClosing] = useState<"won" | "lost" | null>(null);
  const [justDone, setJustDone] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [declining, setDeclining] = useState(false);
  // A half-written comment is still there when the task is opened again.
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const comment = drafts[taskId ?? ""] ?? "";
  const setComment = (text: string) => setDrafts((d) => ({ ...d, [taskId ?? ""]: text }));
  const [typed, setTyped] = useState(false);
  const formOpen = helpOpen || editing;

  useEffect(() => {
    setHelpOpen(false);
    setEditing(false);
  }, [taskId]);
  useEffect(() => {
    if (!formOpen) setTyped(false);
  }, [formOpen]);
  const leave = async () => {
    if (!formOpen || !typed || (await askToLeave())) closeTask();
  };

  const setStatus = trpc.tasks.setStatus.useMutation({ onSuccess: () => action.onSuccess(), onError: action.onError });
  const approve = trpc.tasks.approve.useMutation({ onSuccess: () => action.onSuccess("Approved"), onError: action.onError });
  const addComment = trpc.tasks.comment.useMutation({
    onSuccess: () => {
      setComment("");
      action.onSuccess();
    },
    onError: action.onError,
  });
  const resolveHelp = trpc.tasks.resolveHelp.useMutation({ onSuccess: () => action.onSuccess("Marked as sorted"), onError: action.onError });
  const undelete = trpc.tasks.undelete.useMutation({ onSuccess: () => action.onSuccess("It's back"), onError: action.onError });
  const remove = trpc.tasks.delete.useMutation({
    onSuccess: (_, { id }) => {
      action.onSuccess();
      toast("Task deleted", "ok", { label: "Undo", run: () => undelete.mutate({ id }) });
      closeTask();
    },
    onError: action.onError,
  });

  const p = task?.permissions;
  const openHelp = task?.helpRequests.filter((h) => h.status === "OPEN") ?? [];

  return (
    <Drawer open={Boolean(taskId)} onClose={leave}>
      <div className="flex items-center justify-between border-b border-zinc-100 px-5 py-3">
        <div className="flex items-center gap-2 text-[13px] text-zinc-500">
          {task?.parentTask ? (
            <button className="inline-flex items-center gap-1 py-2 text-left hover:text-zinc-900" onClick={() => openTask(task.parentTask!.id)}>
              <Icon name="arrow_upward" className="text-[16px]" />
              {task.parentTask.title}
            </button>
          ) : (
            "Task"
          )}
        </div>
        <div className="flex items-center gap-1">
          {task && <HelpButton tour="taskDrawer" />}
          {task && (p?.canEdit || p?.canDelete || (p?.canChangeStatus && task.status === "IN_PROGRESS")) && (
            <Menu trigger={(toggle) => <IconButton icon="more_horiz" label="More" onClick={toggle} />}>
              {(close) => (
                <>
                  {p?.canEdit && (
                    <MenuItem icon="edit" onClick={() => { close(); setEditing(true); }}>
                      Edit
                    </MenuItem>
                  )}
                  {p?.canChangeStatus && task.status === "IN_PROGRESS" && (
                    <MenuItem icon="undo" onClick={() => { close(); setStatus.mutate({ id: task.id, status: "TODO" }); }}>
                      Set back to not started
                    </MenuItem>
                  )}
                  {p?.canDelete && (
                    <MenuItem
                      icon="delete"
                      danger
                      onClick={async () => {
                        close();
                        const more = [task.subTasks.length > 0 && "smaller tasks", task.comments.length > 0 && "comments"].filter(Boolean).join(" and ");
                        if (await ask({ title: "Delete this task?", body: `“${task.title}”${more ? `, with its ${more},` : ""} will be gone${task.assignee.id === me?.id ? "" : ` from ${task.assignee.name}'s list too`}.`, yes: "Delete", danger: true })) remove.mutate({ id: task.id });
                      }}
                    >
                      Delete
                    </MenuItem>
                  )}
                </>
              )}
            </Menu>
          )}
          <IconButton icon="close" label="Close" onClick={leave} />
        </div>
      </div>

      <div className="flex-1 overflow-y-auto">
        {!task && !error && <PageLoading kind="rows" />}
        {!task && error && <div className="p-5"><ErrorNote error={error} /></div>}
        {task && (
          <div className="space-y-6 px-5 py-5">
            {task.status === "AWAITING_APPROVAL" && (
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-4">
                <p className="text-sm font-medium text-amber-900">Waiting for approval</p>
                <p className="mt-1 text-[13px] text-amber-800">
                  {task.createdBy.name} wants to give this to {task.assignee.name}. {task.assignee.name.split(" ")[0]}'s Team Lead or Deputy has to approve it first.
                </p>
                {p?.canApprove && (
                  <div className="mt-3 flex gap-2">
                    <Button size="sm" variant="primary" loading={approve.isPending} onClick={() => approve.mutate({ id: task.id })}>
                      Approve
                    </Button>
                    <Button size="sm" onClick={() => setDeclining(true)}>
                      Decline
                    </Button>
                    <DeclineDialog open={declining} taskId={task.id} onClose={() => setDeclining(false)} />
                  </div>
                )}
              </div>
            )}
            {task.status === "DECLINED" && (
              <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-4 text-[13px] text-zinc-700">
                <span className="font-medium">{task.approvedBy?.name ?? "Their lead"} declined this.</span> {task.declineReason}
              </div>
            )}

            {editing ? (
              <div onInput={() => setTyped(true)}>
                <EditTask task={task} onDone={() => setEditing(false)} />
              </div>
            ) : (
              <div data-tour="td-title">
                <h2 className="text-xl font-semibold leading-snug text-zinc-900">{task.title}</h2>
                {task.description && <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-zinc-700">{task.description}</p>}
              </div>
            )}

            {task.outcome === "CLAIMED" && (
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-4">
                <p className="text-sm font-medium text-amber-900">
                  {p?.canCheckResult ? `${task.assignee.name} says this happened. Is that right?` : "Not confirmed yet"}
                </p>
                <p className="mt-1 whitespace-pre-wrap text-[13px] text-amber-900">
                  {task.resultNote ? `“${task.resultNote}”` : p?.canCheckResult ? "They didn't add any details." : "It counts already. Whoever runs the goal is asked if it's right."}
                </p>
                {p?.canCheckResult && (
                  <div className="mt-3">
                    <ConfirmResult taskId={task.id} />
                  </div>
                )}
              </div>
            )}
            {(task.outcome === "CONFIRMED" || task.outcome === "LOST") && (
              <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-4 text-[13px] text-zinc-700">
                <span className="font-medium text-zinc-900">
                  {task.outcome === "LOST" ? "It didn't happen, so the goal didn't move." : `Counted${task.outcomeCheckedBy ? `, confirmed by ${task.outcomeCheckedBy}` : ""}.`}
                </span>{" "}
                {task.resultNote}
              </div>
            )}
            {task.wig && closing && <ResultDialog task={task} open won={closing === "won"} onClose={() => setClosing(null)} />}

            {p?.canChangeStatus ? (
              <div data-tour="td-status" className="space-y-2">
                {task.status === "BLOCKED" && <p className="text-sm font-medium text-red-700">You&apos;re stuck on this{openHelp.length > 0 ? `. Asked ${openHelp.map((h) => h.helper.name.split(" ")[0]).join(", ")} for help.` : "."}</p>}
                {task.status === "DONE" ? (
                  <div className="flex items-center gap-3">
                    <Badge tone="green" icon={justDone === task.id ? undefined : "check_circle"} className="px-2.5 py-1.5 text-sm">
                      {justDone === task.id && <PouredTick />}
                      Done
                    </Badge>
                    {(p.canMarkDone || task.wig) && (
                      <Button size="sm" variant="ghost" disabled={setStatus.isPending} onClick={() => setStatus.mutate({ id: task.id, status: "TODO" })}>
                        {task.wig ? "Open it again" : "Not finished after all"}
                      </Button>
                    )}
                  </div>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    {p.canMarkDone && (
                      <Button variant="success" icon="check" disabled={setStatus.isPending} onClick={() => {
                        if (task.wig) return setClosing("won");
                        setJustDone(task.id);
                        setStatus.mutate({ id: task.id, status: "DONE" });
                      }}>
                        {task.wig ? "We got it" : "Done"}
                      </Button>
                    )}
                    {task.status === "TODO" && (
                      <Button icon="play_arrow" disabled={setStatus.isPending} onClick={() => setStatus.mutate({ id: task.id, status: "IN_PROGRESS" })}>
                        Start
                      </Button>
                    )}
                    {task.status === "BLOCKED" ? (
                      <>
                        <Button disabled={setStatus.isPending} onClick={() => setStatus.mutate({ id: task.id, status: "IN_PROGRESS" })}>
                          I&apos;m moving again
                        </Button>
                        {openHelp.length === 0 && (
                          <Button icon="support" onClick={() => setHelpOpen(true)}>
                            Ask for help
                          </Button>
                        )}
                      </>
                    ) : (
                      <Button icon="front_hand" onClick={() => setHelpOpen(true)}>
                        I&apos;m stuck
                      </Button>
                    )}
                    {task.wig && (
                      <Button variant="ghost" onClick={() => setClosing("lost")}>
                        It didn&apos;t happen
                      </Button>
                    )}
                  </div>
                )}
                {task.status === "IN_PROGRESS" && <p className="text-[13px] text-zinc-500">You&apos;ve started this.</p>}
                <p className="text-xs empty:hidden"><WaitingMark taskId={task.id} /></p>
                {!p.canMarkDone && task.status !== "DONE" && <p className="text-xs text-zinc-500">{task.wig ? "Finish its parts, then say if you got it." : "This finishes by itself when all its parts are done."}</p>}
              </div>
            ) : (
              <Badge tone={STATUS_META[task.status].tone} icon={STATUS_META[task.status].icon} className="text-[13px]">
                {STATUS_META[task.status].label}
              </Badge>
            )}

            <dl data-tour="td-details" className="grid grid-cols-[8rem_1fr] gap-x-3 gap-y-2.5 text-sm">
              <dt className="text-zinc-500">For</dt>
              <dd className="flex items-center gap-2 text-zinc-900">
                <Avatar name={task.assignee.name} size="sm" />
                {task.assignee.id === me?.id ? "You" : task.assignee.name}
              </dd>
              {task.createdBy.id !== task.assignee.id && (
                <>
                  <dt className="text-zinc-500">From</dt>
                  <dd className="text-zinc-900">{task.createdBy.id === me?.id ? "You" : task.createdBy.name}</dd>
                </>
              )}
              {task.deadline && (
                <>
                  <dt className="text-zinc-500">Due</dt>
                  <dd>
                    <Badge tone={dueLabel(task.deadline, task.status === "DONE")!.tone}>{fmtDate(task.deadline, { weekday: "short", day: "numeric", month: "short" })}</Badge>
                  </dd>
                </>
              )}
              {task.repeat && (
                <>
                  <dt className="text-zinc-500">Repeats</dt>
                  <dd className="text-zinc-900">
                    {REPEATS[task.repeat]}
                    <span className="block text-xs text-zinc-500">{task.status === "DONE" ? "The next one is on the list." : "When this one is done, the next one goes on the list."}</span>
                  </dd>
                </>
              )}
              {task.wig && (
                <>
                  <dt className="text-zinc-500">Result for</dt>
                  <dd className="text-zinc-900">
                    {task.wig.title}{" "}
                    <span className="text-zinc-500">
                      (+{fmtNumber(task.countValue)} {fmtUnit(task.countValue, task.wig.unit)}{task.status === "DONE" ? "" : " if it happens"})
                    </span>
                  </dd>
                </>
              )}
              {task.leadMeasure && (
                <>
                  <dt className="text-zinc-500">Counts toward</dt>
                  <dd className="text-zinc-900">
                    {task.leadMeasure.name}{" "}
                    <span className="text-zinc-500">
                      (+{fmtNumber(task.countValue)} {fmtUnit(task.countValue, task.leadMeasure.unit)})
                    </span>
                    <span className="block text-xs text-zinc-500">Goal: {task.leadMeasure.wig.title}</span>
                  </dd>
                </>
              )}
              {task.approvedBy && task.status !== "DECLINED" && (
                <>
                  <dt className="text-zinc-500">Approved by</dt>
                  <dd className="text-zinc-900">{task.approvedBy.name}</dd>
                </>
              )}
              {task.completedAt && (
                <>
                  <dt className="text-zinc-500">Completed</dt>
                  <dd className="text-zinc-900">{fmtDateTime(task.completedAt)}</dd>
                </>
              )}
            </dl>

            {helpOpen && (
              <div onInput={() => setTyped(true)}>
              <HelpForm
                taskId={task.id}
                alreadyBlocked={task.status === "BLOCKED"}
                onClose={() => setHelpOpen(false)}
                onBlockOnly={() => {
                  setStatus.mutate({ id: task.id, status: "BLOCKED" });
                  setHelpOpen(false);
                }}
              />
              </div>
            )}

            {task.helpRequests.length > 0 && (
              <section>
                <h3 className="mb-2 text-sm font-semibold text-zinc-900">Help</h3>
                <div className="space-y-2">
                  {task.helpRequests.map((h) => (
                    <div key={h.id} className={cn("rounded-lg border p-3", h.status === "OPEN" ? "border-red-200 bg-red-50/50" : "border-zinc-200")}>
                      <div className="flex items-center justify-between gap-2 text-[13px]">
                        <span className="text-zinc-700">
                          <span className="font-medium text-zinc-900">{h.requester.id === me?.id ? "You" : h.requester.name}</span> asked{" "}
                          <span className="font-medium text-zinc-900">{h.helper.id === me?.id ? "you" : h.helper.name}</span> · {timeAgo(h.createdAt)}
                        </span>
                        {h.status === "OPEN" ? (
                          (h.helper.id === me?.id || h.requester.id === me?.id) && (
                            <Button size="sm" variant="ghost" onClick={() => resolveHelp.mutate({ helpRequestId: h.id })}>
                              Sorted
                            </Button>
                          )
                        ) : (
                          <Badge tone="green">Sorted</Badge>
                        )}
                      </div>
                      <p className="mt-1 whitespace-pre-wrap text-sm text-zinc-800">{h.message}</p>
                    </div>
                  ))}
                </div>
                {p?.canAskForHelp && !helpOpen && openHelp.length > 0 && (
                  <button className="mt-2 text-[13px] font-medium text-zinc-600 hover:text-zinc-900" onClick={() => setHelpOpen(true)}>
                    + Ask someone else
                  </button>
                )}
              </section>
            )}

            {task.subTasks.length > 0 && (
              <section data-tour="td-subtasks">
                <h3 className="mb-2 text-sm font-semibold text-zinc-900">
                  Parts <span className="font-normal text-zinc-500">{task.subTasks.filter((s) => s.status === "DONE").length} of {task.subTasks.length} done</span>
                </h3>
                <div className="divide-y divide-zinc-100 rounded-lg border border-zinc-200">
                  {task.subTasks.map((s) => (
                    <button key={s.id} onClick={() => openTask(s.id)} className="flex w-full items-center gap-2.5 px-3 py-2 text-left hover:bg-zinc-50">
                      <Icon name={STATUS_META[s.status].icon} filled={s.status === "DONE"} className={cn("text-[18px]", s.status === "DONE" ? "text-emerald-600" : s.status === "BLOCKED" ? "text-red-600" : "text-zinc-400")} />
                      <span className={cn("flex-1 text-sm", s.status === "DONE" && "text-zinc-500 line-through")}>{s.title}</span>
                      <Avatar name={s.assignee.name} size="sm" />
                    </button>
                  ))}
                </div>
              </section>
            )}
            {p?.canAddSubTasks && (
              <Button size="sm" variant="ghost" icon="add" className="-ml-3" data-tour="td-split" onClick={() => openNewTask({ parentTaskId: task.id, parentTitle: task.title })}>
                {task.subTasks.length > 0 ? "Add another part" : "Break into smaller tasks"}
              </Button>
            )}

            <section data-tour="td-comments">
              <h3 className="mb-2 text-sm font-semibold text-zinc-900">Comments</h3>
              <div className="space-y-3">
                {task.comments.map((c) => (
                  <div key={c.id} className="flex gap-2.5">
                    <Avatar name={c.author.name} size="sm" />
                    <div className="min-w-0 flex-1">
                      <p className="text-[13px] text-zinc-500">
                        <span className="font-medium text-zinc-900">{c.author.name}</span> · {timeAgo(c.createdAt)}
                      </p>
                      <p className="whitespace-pre-wrap text-sm text-zinc-800">{c.body}</p>
                    </div>
                  </div>
                ))}
              </div>
              <form
                className="mt-3 flex flex-wrap items-end gap-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (comment.trim()) addComment.mutate({ id: task.id, body: comment.trim() });
                }}
              >
                <Textarea rows={1} value={comment} onChange={(e) => setComment(e.target.value)} placeholder="Write a comment" aria-label="Write a comment" className="w-auto min-h-10 min-w-0 flex-1" />
                <Button type="submit" variant="secondary" why={!comment.trim() && "Write something first."} loading={addComment.isPending}>
                  Send
                </Button>
              </form>
            </section>
          </div>
        )}
      </div>
    </Drawer>
  );
}

function HelpForm({ taskId, alreadyBlocked, onClose, onBlockOnly }: { taskId: string; alreadyBlocked: boolean; onClose: () => void; onBlockOnly: () => void }) {
  const [helperId, setHelperId] = useState<string | null>(null);
  const [message, setMessage] = useState("");
  const action = useAction();
  const ask = trpc.tasks.requestHelp.useMutation({
    onSuccess: () => {
      action.onSuccess("Help requested — they've been notified");
      onClose();
    },
    onError: action.onError,
  });
  return (
    <section className="space-y-3 rounded-xl border border-red-200 bg-red-50/40 p-4">
      <div>
        <h3 className="text-sm font-semibold text-zinc-900">Who can help you?</h3>
        <p className="text-[13px] text-zinc-600">Anyone in the company. They'll be told straight away.</p>
      </div>
      <PersonPicker mode="help" value={helperId} onChange={setHelperId} />
      <Field label="What do you need from them?">
        <Textarea value={message} onChange={(e) => setMessage(e.target.value)} placeholder="e.g. I need to know how many floors there are before I can draw the map" />
      </Field>
      <div className="flex flex-wrap justify-end gap-2">
        <Button size="sm" variant="ghost" onClick={onClose}>
          Cancel
        </Button>
        {!alreadyBlocked && (
          <Button size="sm" onClick={onBlockOnly}>
            Just mark me stuck
          </Button>
        )}
        <Button size="sm" variant="primary" why={!helperId ? "Pick who can help you first." : !message.trim() && "Say what you need from them first."} loading={ask.isPending} onClick={() => ask.mutate({ id: taskId, helperId: helperId!, message: message.trim() })}>
          Ask for help
        </Button>
      </div>
    </section>
  );
}

function EditTask({ task, onDone }: { task: TaskDetail; onDone: () => void }) {
  const [title, setTitle] = useState(task.title);
  const [description, setDescription] = useState(task.description ?? "");
  const [deadline, setDeadline] = useState(deadlineToDateInput(task.deadline));
  const was = task.wig ? `goal:${task.wig.id}` : task.leadMeasure ? `lm:${task.leadMeasure.id}` : "";
  const [countsFor, setCountsFor] = useState(was);
  const [countValue, setCountValue] = useState(String(task.countValue));
  const link = useCountsFor(task.assigneeId, countsFor, true);
  const [repeat, setRepeat] = useState<Repeat>(task.repeat ?? "");
  const mayRepeat = !task.parentTask && !link.chosen?.isGoal && !countsFor.startsWith("goal:");
  const repeats = mayRepeat ? repeat : "";
  const action = useAction();
  const update = trpc.tasks.update.useMutation({
    onSuccess: () => {
      action.onSuccess("Saved");
      onDone();
    },
    onError: action.onError,
  });
  return (
    <div className="space-y-3">
      <Field label="What needs to be done?">
        <Input value={title} onChange={(e) => setTitle(e.target.value)} className="text-base font-medium" />
      </Field>
      <Field label="Instructions (optional)">
        <Textarea value={description} onChange={(e) => setDescription(e.target.value)} rows={5} />
      </Field>
      <Field label="Due">
        <Input type="date" value={deadline} onChange={(e) => setDeadline(e.target.value)} className="w-auto" />
      </Field>
      {mayRepeat && <RepeatField value={repeat} onChange={setRepeat} />}
      <CountsForFields link={link} value={countsFor} onChange={setCountsFor} amount={countValue} onAmount={setCountValue} />
      <div className="flex justify-end gap-2">
        <Button size="sm" variant="ghost" onClick={onDone}>
          Cancel
        </Button>
        <Button
          size="sm"
          variant="primary"
          loading={update.isPending}
          why={!title.trim() ? "A task needs a name." : repeats && !deadline && NEEDS_DATE}
          onClick={() =>
            update.mutate({
              id: task.id,
              title: title.trim(),
              description: description.trim() || null,
              deadline: dateInputToDeadline(deadline),
              // Only send the link when it changed, so a target that has since closed isn't lost.
              ...(countsFor === was ? {} : link.ids),
              countValue: countsFor ? Number(countValue) || 1 : undefined,
              repeat: repeats || null,
            })
          }
        >
          Save
        </Button>
      </div>
    </div>
  );
}

export function TasksEmpty({ title = "Nothing here", body }: { title?: string; body?: string }) {
  return <EmptyState icon="task_alt" title={title} body={body} compact />;
}

export { toast };
