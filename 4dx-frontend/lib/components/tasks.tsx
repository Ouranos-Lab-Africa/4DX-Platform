"use client";

import { useEffect, useMemo, useState } from "react";
import { trpc } from "../trpc";
import { useAction, useMe, useTaskUi } from "../app-state";
import { HelpButton } from "../help/tour";
import { dueLabel, fmtDate, fmtDateTime, fmtNumber, fmtUnit, ORG_ROLE_LABEL, STATUS_META, TEAM_ROLE_LABEL, timeAgo } from "../format";
import type { Person, TaskDetail, TaskItem, TaskStatus } from "../types";
import {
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
  Modal,
  PageLoading,
  Select,
  Spinner,
  Textarea,
  toast,
} from "../ui";

// ─── Helpers ────────────────────────────────────────────────────────────────

/** "2026-12-21" → end of that day, local time (a task due today isn't overdue until tonight). */
function dateInputToDeadline(value: string) {
  return value ? new Date(`${value}T23:59:00`) : null;
}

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
  const setStatus = trpc.tasks.setStatus.useMutation({ onSuccess: () => action.onSuccess(), onError: action.onError });
  const approve = trpc.tasks.approve.useMutation({ onSuccess: () => action.onSuccess("Approved — it's on their list now"), onError: action.onError });
  const [declining, setDeclining] = useState(false);

  const mine = task.assigneeId === me?.id;
  const subTotal = task.subTasks.length;
  const subDone = task.subTasks.filter((s) => s.status === "DONE").length;
  const live = !["AWAITING_APPROVAL", "DECLINED"].includes(task.status);
  const canTick = mine && live && subTotal === 0;
  const done = task.status === "DONE";
  const due = dueLabel(task.deadline, done);
  const meta = STATUS_META[task.status];

  return (
    <div className="group flex items-start gap-3 px-4 py-3 hover:bg-zinc-50/80">
      <button
        disabled={!canTick || setStatus.isPending}
        onClick={() => setStatus.mutate({ id: task.id, status: done ? "TODO" : "DONE" })}
        aria-label={done ? "Mark as not done" : "Mark as done"}
        title={canTick ? (done ? "Mark as not done" : "Mark as done") : mine && live && subTotal > 0 ? "Finishes by itself when all its sub-tasks are done" : meta.label}
        className={cn(
          "mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full",
          canTick ? "text-zinc-400 hover:text-emerald-600" : "cursor-default",
          done && "text-emerald-600",
          task.status === "BLOCKED" && "text-red-600",
          task.status === "IN_PROGRESS" && "text-sky-600",
          task.status === "AWAITING_APPROVAL" && "text-amber-600",
        )}
      >
        {setStatus.isPending ? <Spinner /> : <Icon name={canTick && !done && task.status === "TODO" ? "radio_button_unchecked" : meta.icon} filled={done} className="text-[22px]" />}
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
          {task.status !== "TODO" && task.status !== "DONE" && <Badge tone={meta.tone}>{meta.label}</Badge>}
          {due && <Badge tone={due.tone}>{due.text}</Badge>}
          {task.leadMeasure && (
            <span className="inline-flex items-center gap-1 text-zinc-600">
              <Icon name="trending_up" className="text-[14px]" />
              {fmtNumber(task.countValue)} {fmtUnit(task.countValue, task.leadMeasure.unit)}
            </span>
          )}
          {subTotal > 0 && (
            <span className="inline-flex items-center gap-1">
              <Icon name="account_tree" className="text-[14px]" />
              {subDone}/{subTotal}
            </span>
          )}
          {task.helpRequests.length > 0 && (
            <span className="inline-flex items-center gap-1 text-red-700">
              <Icon name="support" className="text-[14px]" />
              asked {task.helpRequests.map((h) => h.helper.name.split(" ")[0]).join(", ")}
            </span>
          )}
          {task._count.comments > 0 && (
            <span className="inline-flex items-center gap-1">
              <Icon name="chat_bubble" className="text-[13px]" />
              {task._count.comments}
            </span>
          )}
          {task.parentTask && <span className="truncate">↳ {task.parentTask.title}</span>}
        </div>
        {task.status === "DECLINED" && task.declineReason && <p className="mt-1 text-xs text-zinc-500">Declined: “{task.declineReason}”</p>}
      </button>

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
          <Button variant="primary" disabled={!reason.trim()} loading={decline.isPending} onClick={() => decline.mutate({ id: taskId, reason })}>
            Decline
          </Button>
        </>
      }
    >
      <Field label="Why?" hint="The person who sent it will see this.">
        <Textarea autoFocus value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. She's fully booked on client visits this week" />
      </Field>
    </Modal>
  );
}

// ─── Quick add (for yourself) ───────────────────────────────────────────────

export function QuickAdd({ placeholder = "Add a task for yourself and press Enter" }: { placeholder?: string }) {
  const [title, setTitle] = useState("");
  const action = useAction();
  const openNewTask = useTaskUi((s) => s.openNewTask);
  const create = trpc.tasks.create.useMutation({
    onSuccess: () => {
      setTitle("");
      action.onSuccess();
    },
    onError: action.onError,
  });
  return (
    <form
      data-tour="quick-add"
      className="flex items-center gap-2 border-b border-zinc-100 px-4 py-2.5"
      onSubmit={(e) => {
        e.preventDefault();
        if (title.trim()) create.mutate({ title: title.trim() });
      }}
    >
      <Icon name="add" className="text-[22px] text-zinc-400" />
      <input
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        placeholder={placeholder}
        className="h-8 flex-1 bg-transparent text-sm placeholder:text-zinc-400 focus:outline-none"
      />
      {create.isPending ? <Spinner /> : null}
      <button type="button" onClick={() => openNewTask({})} className="text-xs font-medium text-zinc-500 hover:text-zinc-900">
        More details
      </button>
    </form>
  );
}

// ─── Person picker ──────────────────────────────────────────────────────────

export function PersonPicker({
  mode,
  value,
  onChange,
}: {
  mode: "assign" | "help";
  value: string | null;
  onChange: (id: string) => void;
}) {
  const { data, isLoading } = trpc.people.list.useQuery(undefined, { staleTime: 60_000 });
  const { data: me } = useMe();
  const [query, setQuery] = useState("");

  const people = useMemo(() => {
    const list = (data?.people ?? []).filter((p) => (mode === "assign" ? p.assign !== null : p.id !== me?.id));
    const q = query.trim().toLowerCase();
    const filtered = q ? list.filter((p) => `${p.name} ${p.email} ${personSubtitle(p)}`.toLowerCase().includes(q)) : list;
    return [...filtered].sort((a, b) => (a.assign === "SELF" ? -1 : b.assign === "SELF" ? 1 : 0));
  }, [data, mode, me, query]);

  if (isLoading) return <div className="py-4 text-center text-zinc-400"><Spinner /></div>;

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
  const [leadMeasureId, setLeadMeasureId] = useState("");
  const [countValue, setCountValue] = useState("1");

  useEffect(() => {
    if (!newTask) return;
    setTitle("");
    setDescription("");
    setDeadline("");
    setAssigneeId(newTask.assigneeId ?? me?.id ?? null);
    setLeadMeasureId(newTask.leadMeasureId ?? "");
    setCountValue("1");
  }, [newTask, me?.id]);

  const canAssignOthers = (peopleData?.people ?? []).some((p) => p.assign === "DIRECT" || p.assign === "APPROVAL");
  const assignee = peopleData?.people.find((p) => p.id === assigneeId);
  const linkable = trpc.tasks.linkableLeadMeasures.useQuery({ assigneeId: assigneeId ?? undefined }, { enabled: Boolean(newTask && assigneeId) });
  const lm = linkable.data?.find((l) => l.id === leadMeasureId);

  useEffect(() => {
    if (leadMeasureId && linkable.data && !linkable.data.some((l) => l.id === leadMeasureId)) setLeadMeasureId("");
  }, [linkable.data, leadMeasureId]);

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

  const submit = () =>
    create.mutate({
      title: title.trim(),
      description: description.trim() || null,
      assigneeId: assigneeId ?? undefined,
      deadline: dateInputToDeadline(deadline),
      leadMeasureId: leadMeasureId || null,
      countValue: leadMeasureId ? Number(countValue) || 1 : undefined,
      parentTaskId: newTask?.parentTaskId,
    });

  const grouped = useMemo(() => {
    const groups = new Map<string, { label: string; items: NonNullable<typeof linkable.data> }>();
    for (const l of linkable.data ?? []) {
      const key = l.wig.id;
      const label = `${l.wig.team ? l.wig.team.name : "Company"} — ${l.wig.title}`;
      if (!groups.has(key)) groups.set(key, { label, items: [] });
      groups.get(key)!.items.push(l);
    }
    return [...groups.values()];
  }, [linkable.data]);

  return (
    <Modal
      open={Boolean(newTask)}
      onClose={closeNewTask}
      title={newTask?.parentTaskId ? "Break down into a sub-task" : "New task"}
      wide
      help={<HelpButton tour="newTask" />}
      footer={
        <>
          <Button onClick={closeNewTask}>Cancel</Button>
          <Button variant="primary" disabled={!title.trim() || !assigneeId} loading={create.isPending} onClick={submit}>
            {assignee?.assign === "APPROVAL" ? "Send for approval" : assigneeId === me?.id ? "Add task" : "Assign task"}
          </Button>
        </>
      }
    >
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (title.trim() && assigneeId) submit();
        }}
      >
        {newTask?.parentTitle && (
          <p className="rounded-lg bg-zinc-50 px-3 py-2 text-[13px] text-zinc-600">
            Part of <span className="font-medium text-zinc-900">{newTask.parentTitle}</span>. It completes automatically when every sub-task is done.
          </p>
        )}
        <Field label="Title" tour="nt-title">
          <Input autoFocus value={title} onChange={(e) => setTitle(e.target.value)} placeholder="What needs to be done?" />
        </Field>
        <Field label="Description" tour="nt-description" hint="Instructions, links, what “done” looks like.">
          <Textarea value={description} onChange={(e) => setDescription(e.target.value)} rows={4} />
        </Field>

        {canAssignOthers ? (
          <Field label="Assign to" tour="nt-assign" hint={peopleData?.rule}>
            <PersonPicker mode="assign" value={assigneeId} onChange={setAssigneeId} />
          </Field>
        ) : (
          <p className="text-[13px] text-zinc-500">This task is for you.</p>
        )}

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Deadline (optional)" tour="nt-deadline">
            <Input type="date" value={deadline} onChange={(e) => setDeadline(e.target.value)} />
          </Field>
          <Field label="Counts toward (optional)" tour="nt-link" hint={linkable.data?.length === 0 ? "No lead measures available for this person yet." : "Only linked tasks move a lead measure."}>
            <Select value={leadMeasureId} onChange={(e) => setLeadMeasureId(e.target.value)} disabled={!linkable.data?.length}>
              <option value="">Not linked — just a task</option>
              {grouped.map((g) => (
                <optgroup key={g.label} label={g.label}>
                  {g.items.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.name}
                    </option>
                  ))}
                </optgroup>
              ))}
            </Select>
          </Field>
        </div>
        {lm && (
          <Field label={`When done, this counts as how many ${lm.unit}?`}>
            <Input type="number" min="0.1" step="any" value={countValue} onChange={(e) => setCountValue(e.target.value)} className="max-w-32" />
          </Field>
        )}
        <ErrorNote error={create.error} />
        <button type="submit" className="hidden" />
      </form>
    </Modal>
  );
}

// ─── Task drawer ────────────────────────────────────────────────────────────

const STATUS_CHOICES = ["TODO", "IN_PROGRESS", "BLOCKED", "DONE"] as const satisfies readonly TaskStatus[];

export function TaskDrawer() {
  const { taskId, closeTask, openTask, openNewTask } = useTaskUi();
  const { data: me } = useMe();
  const action = useAction();
  const { data: task, isLoading, error } = trpc.tasks.get.useQuery({ id: taskId ?? "" }, { enabled: Boolean(taskId), refetchInterval: 15_000 });

  const [helpOpen, setHelpOpen] = useState(false);
  const [editing, setEditing] = useState(false);
  const [declining, setDeclining] = useState(false);
  const [comment, setComment] = useState("");

  useEffect(() => {
    setHelpOpen(false);
    setEditing(false);
    setComment("");
  }, [taskId]);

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
  const remove = trpc.tasks.delete.useMutation({
    onSuccess: () => {
      action.onSuccess("Task deleted");
      closeTask();
    },
    onError: action.onError,
  });

  const p = task?.permissions;
  const openHelp = task?.helpRequests.filter((h) => h.status === "OPEN") ?? [];

  return (
    <Drawer open={Boolean(taskId)} onClose={closeTask}>
      <div className="flex items-center justify-between border-b border-zinc-100 px-5 py-3">
        <div className="flex items-center gap-2 text-[13px] text-zinc-500">
          {task?.parentTask ? (
            <button className="inline-flex items-center gap-1 hover:text-zinc-900" onClick={() => openTask(task.parentTask!.id)}>
              <Icon name="arrow_upward" className="text-[16px]" />
              {task.parentTask.title}
            </button>
          ) : (
            "Task"
          )}
        </div>
        <div className="flex items-center gap-1">
          {task && <HelpButton tour="taskDrawer" />}
          {p?.canEdit && !editing && <IconButton icon="edit" label="Edit" onClick={() => setEditing(true)} />}
          {p?.canDelete && (
            <IconButton
              icon="delete"
              label="Delete"
              onClick={() => {
                if (confirm("Delete this task? Its sub-tasks and comments go too.")) remove.mutate({ id: task!.id });
              }}
            />
          )}
          <IconButton icon="close" label="Close" onClick={closeTask} />
        </div>
      </div>

      <div className="flex-1 overflow-y-auto">
        {isLoading && <PageLoading />}
        {error && <div className="p-5"><ErrorNote error={error} /></div>}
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
              <EditTask task={task} onDone={() => setEditing(false)} />
            ) : (
              <div data-tour="td-title">
                <h2 className="text-xl font-semibold leading-snug text-zinc-900">{task.title}</h2>
                {task.description ? (
                  <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-zinc-700">{task.description}</p>
                ) : (
                  <p className="mt-2 text-sm text-zinc-400">No description.</p>
                )}
              </div>
            )}

            {p?.canChangeStatus ? (
              <div data-tour="td-status">
                <div className="grid grid-cols-4 gap-1 rounded-lg bg-zinc-100 p-1">
                  {STATUS_CHOICES.map((s) => {
                    const disabled = s === "DONE" && !p.canMarkDone;
                    return (
                      <button
                        key={s}
                        disabled={disabled || setStatus.isPending}
                        title={disabled ? "Finishes automatically when all sub-tasks are done" : undefined}
                        onClick={() => {
                          if (s === "BLOCKED") setHelpOpen(true);
                          else setStatus.mutate({ id: task.id, status: s });
                        }}
                        className={cn(
                          "flex items-center justify-center gap-1 rounded-md py-2 text-[13px] font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-40",
                          task.status === s
                            ? s === "DONE"
                              ? "bg-emerald-600 text-white"
                              : s === "BLOCKED"
                                ? "bg-red-600 text-white"
                                : "bg-white text-zinc-900 shadow-sm"
                            : "text-zinc-600 hover:text-zinc-900",
                        )}
                      >
                        {STATUS_META[s].label}
                      </button>
                    );
                  })}
                </div>
                {!p.canMarkDone && <p className="mt-2 text-xs text-zinc-500">This task finishes by itself when all its sub-tasks are done.</p>}
                {task.status === "BLOCKED" && openHelp.length === 0 && (
                  <button className="mt-2 text-[13px] font-medium text-red-700 hover:underline" onClick={() => setHelpOpen(true)}>
                    Ask someone for help →
                  </button>
                )}
              </div>
            ) : (
              <Badge tone={STATUS_META[task.status].tone} icon={STATUS_META[task.status].icon} className="text-[13px]">
                {STATUS_META[task.status].label}
              </Badge>
            )}

            <dl data-tour="td-details" className="grid grid-cols-[8rem_1fr] gap-x-3 gap-y-2.5 text-sm">
              <dt className="text-zinc-500">Assigned to</dt>
              <dd className="flex items-center gap-2 text-zinc-900">
                <Avatar name={task.assignee.name} size="sm" />
                {task.assignee.id === me?.id ? "You" : task.assignee.name}
              </dd>
              <dt className="text-zinc-500">Given by</dt>
              <dd className="text-zinc-900">{task.createdBy.id === task.assignee.id ? "Self-created" : task.createdBy.id === me?.id ? "You" : task.createdBy.name}</dd>
              <dt className="text-zinc-500">Deadline</dt>
              <dd>{task.deadline ? <Badge tone={dueLabel(task.deadline, task.status === "DONE")!.tone}>{fmtDate(task.deadline, { weekday: "short", day: "numeric", month: "short" })}</Badge> : <span className="text-zinc-400">None</span>}</dd>
              <dt className="text-zinc-500">Counts toward</dt>
              <dd className="text-zinc-900">
                {task.leadMeasure ? (
                  <>
                    {task.leadMeasure.name} <span className="text-zinc-500">· {fmtNumber(task.countValue)} {fmtUnit(task.countValue, task.leadMeasure.unit)}</span>
                    <span className="block text-xs text-zinc-500">{task.leadMeasure.wig.title}</span>
                  </>
                ) : (
                  <span className="text-zinc-400">Not linked to a lead measure</span>
                )}
              </dd>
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
              <HelpForm
                taskId={task.id}
                alreadyBlocked={task.status === "BLOCKED"}
                onClose={() => setHelpOpen(false)}
                onBlockOnly={() => {
                  setStatus.mutate({ id: task.id, status: "BLOCKED" });
                  setHelpOpen(false);
                }}
              />
            )}

            {task.helpRequests.length > 0 && (
              <section>
                <h3 className="mb-2 text-[13px] font-semibold uppercase tracking-wide text-zinc-500">Help</h3>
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
                              Mark sorted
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

            {(task.subTasks.length > 0 || p?.canAddSubTasks) && (
              <section data-tour="td-subtasks">
                <div className="mb-2 flex items-center justify-between">
                  <h3 className="text-[13px] font-semibold uppercase tracking-wide text-zinc-500">
                    Sub-tasks {task.subTasks.length > 0 && `· ${task.subTasks.filter((s) => s.status === "DONE").length}/${task.subTasks.length}`}
                  </h3>
                  {p?.canAddSubTasks && (
                    <Button size="sm" variant="ghost" icon="add" onClick={() => openNewTask({ parentTaskId: task.id, parentTitle: task.title })}>
                      Break down
                    </Button>
                  )}
                </div>
                {task.subTasks.length === 0 ? (
                  <p className="text-[13px] text-zinc-500">
                    {me?.isOrgLeader || me?.managesATeam ? "Split this into smaller tasks for your team." : "Split this into smaller steps."} It completes when they're all done.
                  </p>
                ) : (
                  <div className="divide-y divide-zinc-100 rounded-lg border border-zinc-200">
                    {task.subTasks.map((s) => (
                      <button key={s.id} onClick={() => openTask(s.id)} className="flex w-full items-center gap-2.5 px-3 py-2 text-left hover:bg-zinc-50">
                        <Icon name={STATUS_META[s.status].icon} filled={s.status === "DONE"} className={cn("text-[18px]", s.status === "DONE" ? "text-emerald-600" : s.status === "BLOCKED" ? "text-red-600" : "text-zinc-400")} />
                        <span className={cn("flex-1 text-sm", s.status === "DONE" && "text-zinc-500 line-through")}>{s.title}</span>
                        <Avatar name={s.assignee.name} size="sm" />
                      </button>
                    ))}
                  </div>
                )}
              </section>
            )}

            <section data-tour="td-comments">
              <h3 className="mb-2 text-[13px] font-semibold uppercase tracking-wide text-zinc-500">Comments</h3>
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
                className="mt-3 flex items-end gap-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (comment.trim()) addComment.mutate({ id: task.id, body: comment.trim() });
                }}
              >
                <Textarea rows={1} value={comment} onChange={(e) => setComment(e.target.value)} placeholder="Write a comment" className="min-h-10" />
                <Button type="submit" variant="secondary" disabled={!comment.trim()} loading={addComment.isPending}>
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
        <h3 className="text-sm font-semibold text-zinc-900">What's blocking you? Who can help?</h3>
        <p className="text-[13px] text-zinc-600">Anyone in the company. They'll get a notification and an email.</p>
      </div>
      <PersonPicker mode="help" value={helperId} onChange={setHelperId} />
      <Textarea value={message} onChange={(e) => setMessage(e.target.value)} placeholder="e.g. I need the signed pricing approval before I can send the proposal" />
      <div className="flex flex-wrap justify-end gap-2">
        <Button size="sm" variant="ghost" onClick={onClose}>
          Cancel
        </Button>
        {!alreadyBlocked && (
          <Button size="sm" onClick={onBlockOnly}>
            Just mark blocked
          </Button>
        )}
        <Button size="sm" variant="primary" disabled={!helperId || !message.trim()} loading={ask.isPending} onClick={() => ask.mutate({ id: taskId, helperId: helperId!, message: message.trim() })}>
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
  const [leadMeasureId, setLeadMeasureId] = useState(task.leadMeasure?.id ?? "");
  const [countValue, setCountValue] = useState(String(task.countValue));
  const linkable = trpc.tasks.linkableLeadMeasures.useQuery({ assigneeId: task.assigneeId });
  const action = useAction();
  const update = trpc.tasks.update.useMutation({
    onSuccess: () => {
      action.onSuccess("Saved");
      onDone();
    },
    onError: action.onError,
  });
  const lm = linkable.data?.find((l) => l.id === leadMeasureId);
  return (
    <div className="space-y-3">
      <Input value={title} onChange={(e) => setTitle(e.target.value)} className="text-base font-medium" />
      <Textarea value={description} onChange={(e) => setDescription(e.target.value)} rows={5} placeholder="Description" />
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Deadline">
          <Input type="date" value={deadline} onChange={(e) => setDeadline(e.target.value)} />
        </Field>
        <Field label="Counts toward">
          <Select value={leadMeasureId} onChange={(e) => setLeadMeasureId(e.target.value)}>
            <option value="">Not linked</option>
            {linkable.data?.map((l) => (
              <option key={l.id} value={l.id}>
                {l.name} ({l.wig.team?.name ?? "Company"})
              </option>
            ))}
          </Select>
        </Field>
      </div>
      {lm && (
        <Field label={`Counts as how many ${lm.unit}?`}>
          <Input type="number" min="0.1" step="any" value={countValue} onChange={(e) => setCountValue(e.target.value)} className="max-w-32" />
        </Field>
      )}
      <div className="flex justify-end gap-2">
        <Button size="sm" variant="ghost" onClick={onDone}>
          Cancel
        </Button>
        <Button
          size="sm"
          variant="primary"
          loading={update.isPending}
          disabled={!title.trim()}
          onClick={() =>
            update.mutate({
              id: task.id,
              title: title.trim(),
              description: description.trim() || null,
              deadline: dateInputToDeadline(deadline),
              leadMeasureId: leadMeasureId || null,
              countValue: leadMeasureId ? Number(countValue) || 1 : undefined,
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
