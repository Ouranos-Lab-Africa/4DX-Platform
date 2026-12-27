/**
 * Shows a change on screen before the server has seen it, by editing what is kept
 * on the device the way the server will. It only has to be right enough until the
 * change is sent, because everything is then fetched again.
 */
import type { QueryClient } from "@tanstack/react-query";
import type { Me, RouterInputs, RouterOutputs, TaskDetail, TaskItem } from "../types";

type Home = RouterOutputs["home"]["get"];
type People = RouterOutputs["people"]["list"];
type Notices = RouterOutputs["notifications"]["recent"];
type In = RouterInputs["tasks"];

const OPEN = ["TODO", "IN_PROGRESS", "BLOCKED"];
const newId = () => `d${crypto.randomUUID().replace(/-/g, "")}`;

class Kept {
  constructor(private client: QueryClient) {}

  each<T>(path: string, edit: (data: T, input: Record<string, unknown>) => T) {
    for (const q of this.client.getQueryCache().findAll({ queryKey: [path.split(".")] })) {
      if (q.state.data === undefined) continue;
      const input = ((q.queryKey[1] as { input?: Record<string, unknown> } | undefined)?.input ?? {}) as Record<string, unknown>;
      this.client.setQueryData(q.queryKey, edit(q.state.data as T, input));
    }
  }
  first<T>(path: string): T | undefined {
    return this.client.getQueryCache().findAll({ queryKey: [path.split(".")] }).find((q) => q.state.data !== undefined)?.state.data as T | undefined;
  }
  get me() {
    return this.first<Me>("auth.me");
  }
  person(id: string) {
    const p = this.first<People>("people.list")?.people.find((x) => x.id === id);
    return { id, name: p?.name ?? (id === this.me?.id ? this.me.name : "Someone"), assign: p?.assign };
  }
  /** The task as last seen, wherever that was. */
  task(id: string): TaskItem | undefined {
    let found: TaskItem | undefined;
    this.each<TaskDetail>("tasks.get", (t) => (t.id === id && (found = t as unknown as TaskItem), t));
    if (found) return { ...found, _count: { comments: found._count?.comments ?? 0 } } as TaskItem;
    this.each<TaskItem[]>("tasks.list", (l) => ((found ??= l.find((t) => t.id === id)), l));
    this.each<Home>("home.get", (h) => ((found ??= [...h.tasks, ...h.approvals].find((t) => t.id === id)), h));
    return found;
  }

  /** Puts the task in every list it now belongs to, and takes it out of the others. */
  place(task: TaskItem) {
    const me = this.me?.id;
    const has = (list: TaskItem[]) => list.some((t) => t.id === task.id);
    const put = (list: TaskItem[], belongs: boolean, known: boolean) =>
      !belongs ? list.filter((t) => t.id !== task.id) : has(list) ? list.map((t) => (t.id === task.id ? { ...t, ...task } : t)) : known ? [task, ...list] : list;
    this.each<TaskItem[]>("tasks.list", (list, input) => {
      const done = task.status === "DONE";
      const state = input.showDone ? done : input.view === "sent" ? !done : OPEN.includes(task.status);
      const whose = input.view === "mine" ? task.assigneeId === me : input.view === "sent" ? task.createdById === me && task.assigneeId !== me : input.personId ? task.assigneeId === input.personId : true;
      return put(list, state && whose, !input.teamId && !input.leadMeasureId);
    });
    this.each<Home>("home.get", (h) => ({ ...h, tasks: put(h.tasks, task.assigneeId === me && OPEN.includes(task.status), true), approvals: h.approvals.filter((t) => t.id !== task.id || task.status === "AWAITING_APPROVAL") }));
    this.each<TaskDetail>("tasks.get", (t) => {
      if (t.id === task.id) {
        // Lists carry less about a task than its own page does.
        const { helpRequests: _h, subTasks: _s, leadMeasure: _l, ...plain } = task;
        const live = task.status !== "DONE" && t.permissions.canChangeStatus;
        return { ...t, ...plain, permissions: { ...t.permissions, canAskForHelp: live, canAddSubTasks: live && !t.parentTaskId, canApprove: t.permissions.canApprove && task.status === "AWAITING_APPROVAL" } } as TaskDetail;
      }
      return t.subTasks.some((s) => s.id === task.id) ? { ...t, subTasks: t.subTasks.map((s) => (s.id === task.id ? { ...s, status: task.status } : s)) } : t;
    });
  }

  /** So a task made offline can be opened. */
  addDetail(task: TaskDetail) {
    this.client.setQueryData([["tasks", "get"], { input: { id: task.id }, type: "query" }], task);
  }

  /** The weekly targets on the Tasks page. */
  count(leadMeasureId: string | null | undefined, by: number) {
    this.each<Home>("home.get", (h) => ({
      ...h,
      doneThisWeek: Math.max(0, h.doneThisWeek + Math.sign(by)),
      measures: h.measures.map((m) => (m.id === leadMeasureId ? { ...m, actual: Math.max(0, m.actual + by) } : m)),
    }));
  }
}

const short = (s: string) => (s.length > 60 ? `${s.slice(0, 57)}…` : s);

type Kind<I> = {
  /** Things the server would otherwise make up, settled now so later changes can refer to them. */
  prepare?: (input: I) => I;
  label: (input: I, k: Kept) => string;
  taskId: (input: I) => string | undefined;
  /** Returns what the server would have answered. */
  apply: (input: I, k: Kept) => unknown;
};

function makeTask(input: { id?: string; title: string; description?: string | null; deadline?: unknown; assigneeId?: string; parentTaskId?: string; leadMeasureId?: string | null; wigId?: string | null; countValue?: number; repeat?: TaskItem["repeat"] }, k: Kept, status: TaskItem["status"]): TaskItem {
  const me = k.me!;
  const now = new Date();
  const who = input.assigneeId ?? me.id;
  let leadMeasure: TaskItem["leadMeasure"] = null;
  let wig: TaskItem["wig"] = null;
  k.each<RouterOutputs["tasks"]["linkableLeadMeasures"]>("tasks.linkableLeadMeasures", (l) => ((leadMeasure ??= l.find((x) => x.id === input.leadMeasureId) ?? null), l));
  k.each<RouterOutputs["tasks"]["linkableGoals"]>("tasks.linkableGoals", (l) => ((wig ??= l.find((x) => x.id === input.wigId) ?? null), l));
  const parent = input.parentTaskId ? k.task(input.parentTaskId) : undefined;
  return {
    id: input.id!,
    title: input.title,
    description: input.description ?? null,
    deadline: input.deadline ? new Date(input.deadline as string) : null,
    status,
    countValue: input.countValue ?? 1,
    createdAt: now,
    updatedAt: now,
    completedAt: status === "DONE" ? now : null,
    approvedAt: null,
    declineReason: null,
    orgId: me.org?.id ?? "",
    assigneeId: who,
    assignee: { id: who, name: k.person(who).name },
    createdById: me.id,
    createdBy: { id: me.id, name: me.name },
    approvedById: null,
    leadMeasureId: input.leadMeasureId ?? null,
    leadMeasure,
    wigId: input.wigId ?? null,
    wig,
    outcome: null,
    resultNote: null,
    outcomeCheckedBy: null,
    repeat: input.repeat ?? null,
    repeatOf: null,
    parentTaskId: input.parentTaskId ?? null,
    parentTask: parent ? { id: parent.id, title: parent.title } : null,
    subTasks: [],
    helpRequests: [],
    _count: { comments: 0 },
  };
}

function kind<I>(k: Kind<I>) {
  return k as Kind<unknown>;
}
const nameOf = (id: string, k: Kept) => short(k.task(id)?.title ?? "a task");

/** The changes that can wait for internet. Anything else says it needs it. */
export const CAN_WAIT: Record<string, Kind<unknown>> = {
  "tasks.create": kind<In["create"]>({
    prepare: (i) => ({ ...i, id: i.id ?? newId() }),
    label: (i) => `Add “${short(i.title)}”`,
    taskId: (i) => i.id,
    apply: (i, k) => {
      const task = makeTask(i, k, i.assigneeId && k.person(i.assigneeId).assign === "APPROVAL" ? "AWAITING_APPROVAL" : "TODO");
      k.place(task);
      const mine = task.assigneeId === k.me!.id;
      const detail = {
        ...task,
        approvedBy: null,
        leadMeasure: task.leadMeasure ? { ...task.leadMeasure, wig: { title: (task.leadMeasure as { wig?: { title: string } }).wig?.title ?? "" } } : null,
        subTasks: [],
        comments: [],
        helpRequests: [],
        permissions: { canEdit: true, canDelete: false, canChangeStatus: mine, canMarkDone: mine, canApprove: false, canAddSubTasks: mine && !task.parentTaskId, canAskForHelp: mine, canCheckResult: false },
      } as unknown as TaskDetail;
      k.addDetail(detail);
      if (task.parentTaskId)
        k.each<TaskDetail>("tasks.get", (t) => (t.id === task.parentTaskId ? ({ ...t, status: t.status === "TODO" ? "IN_PROGRESS" : t.status, permissions: { ...t.permissions, canMarkDone: false }, subTasks: [...t.subTasks, detail] } as unknown as TaskDetail) : t));
      return task;
    },
  }),

  "tasks.setStatus": kind<In["setStatus"]>({
    label: (i, k) => `${{ DONE: "Finish", TODO: "Reopen", IN_PROGRESS: "Start", BLOCKED: "Say you're stuck on" }[i.status]} “${nameOf(i.id, k)}”`,
    taskId: (i) => i.id,
    apply: (i, k) => {
      const was = k.task(i.id);
      if (!was) return { id: i.id, status: i.status, outcome: null };
      const done = i.status === "DONE";
      const now: TaskItem = {
        ...was,
        status: i.status,
        completedAt: done ? new Date() : null,
        outcome: !done || !was.wigId ? null : i.result?.won === false ? "LOST" : "CLAIMED",
        resultNote: done ? (i.result?.note ?? null) : null,
        countValue: i.result?.amount ?? was.countValue,
      };
      k.place(now);
      if (done !== (was.status === "DONE")) k.count(was.leadMeasureId, done ? now.countValue : -was.countValue);
      return now;
    },
  }),

  "tasks.update": kind<In["update"]>({
    label: (i, k) => `Edit “${nameOf(i.id, k)}”`,
    taskId: (i) => i.id,
    apply: (i, k) => {
      const was = k.task(i.id);
      if (!was) return { id: i.id };
      const now = { ...was, title: i.title ?? was.title, description: i.description === undefined ? was.description : i.description, deadline: i.deadline === undefined ? was.deadline : i.deadline ? new Date(i.deadline as string) : null, countValue: i.countValue ?? was.countValue, repeat: i.repeat === undefined ? was.repeat : i.repeat } as TaskItem;
      k.place(now);
      return now;
    },
  }),

  "tasks.comment": kind<In["comment"]>({
    label: (i, k) => `Comment on “${nameOf(i.id, k)}”: ${short(i.body)}`,
    taskId: (i) => i.id,
    apply: (i, k) => {
      const me = k.me!;
      const comment = { id: newId(), body: i.body, createdAt: new Date(), taskId: i.id, authorId: me.id, author: { id: me.id, name: me.name } };
      k.each<TaskDetail>("tasks.get", (t) => (t.id === i.id ? { ...t, comments: [...t.comments, comment], _count: { comments: t._count.comments + 1 } } : t));
      const more = (t: TaskItem) => (t.id === i.id ? { ...t, _count: { comments: t._count.comments + 1 } } : t);
      k.each<TaskItem[]>("tasks.list", (l) => l.map(more));
      k.each<Home>("home.get", (h) => ({ ...h, tasks: h.tasks.map(more) }));
      return comment;
    },
  }),

  "tasks.requestHelp": kind<In["requestHelp"]>({
    label: (i, k) => `Ask ${k.person(i.helperId).name} for help with “${nameOf(i.id, k)}”`,
    taskId: (i) => i.id,
    apply: (i, k) => {
      const me = k.me!;
      const helper = { id: i.helperId, name: k.person(i.helperId).name };
      const ask = { id: newId(), taskId: i.id, requesterId: me.id, helperId: i.helperId, message: i.message, status: "OPEN" as const, createdAt: new Date(), resolvedAt: null, helper, requester: { id: me.id, name: me.name } };
      const was = k.task(i.id);
      if (was) k.place({ ...was, status: "BLOCKED", completedAt: null, outcome: null, helpRequests: [...was.helpRequests.filter((h) => (h as { status?: string }).status !== "RESOLVED"), { id: ask.id, helper }] });
      k.each<TaskDetail>("tasks.get", (t) => (t.id === i.id ? { ...t, helpRequests: [ask, ...t.helpRequests] } : t));
      return ask;
    },
  }),

  "tasks.resolveHelp": kind<In["resolveHelp"]>({
    label: () => "Mark a request for help as sorted",
    taskId: () => undefined,
    apply: (i, k) => {
      let about: string | undefined;
      k.each<Home>("home.get", (h) => {
        about ??= h.helpRequests.find((r) => r.id === i.helpRequestId)?.task.id;
        return { ...h, helpRequests: h.helpRequests.filter((r) => r.id !== i.helpRequestId) };
      });
      let othersAsked = false;
      k.each<TaskDetail>("tasks.get", (t) => {
        if (t.helpRequests.some((r) => r.id === i.helpRequestId)) {
          about ??= t.id;
          othersAsked = t.helpRequests.some((r) => r.id !== i.helpRequestId && r.status === "OPEN");
        }
        return t;
      });
      const was = about ? k.task(about) : undefined;
      if (was?.status === "BLOCKED" && !othersAsked) k.place({ ...was, status: "IN_PROGRESS" });
      k.each<TaskDetail>("tasks.get", (t) => ({ ...t, helpRequests: t.helpRequests.map((r) => (r.id === i.helpRequestId ? { ...r, status: "RESOLVED" as const } : r)) }));
      return { ok: true };
    },
  }),

  "tasks.quickLog": kind<In["quickLog"]>({
    prepare: (i) => ({ ...i, id: i.id ?? newId() }),
    label: (i) => `Add ${i.amount}${i.note ? `: ${short(i.note)}` : " to a target"}`,
    taskId: (i) => i.id,
    apply: (i, k) => {
      const task = makeTask({ ...i, title: i.note || "Work you added", countValue: i.amount }, k, "DONE");
      k.place(task);
      k.count(i.leadMeasureId, i.amount);
      return task;
    },
  }),

  "tasks.approve": kind<In["approve"]>({
    label: (i, k) => `Approve “${nameOf(i.id, k)}”`,
    taskId: (i) => i.id,
    apply: (i, k) => {
      const was = k.task(i.id);
      if (was) k.place({ ...was, status: "TODO" });
      return was ?? { id: i.id };
    },
  }),

  "tasks.decline": kind<In["decline"]>({
    label: (i, k) => `Decline “${nameOf(i.id, k)}”`,
    taskId: (i) => i.id,
    apply: (i, k) => {
      const was = k.task(i.id);
      if (was) k.place({ ...was, status: "DECLINED", declineReason: i.reason });
      return was ?? { id: i.id };
    },
  }),

  "notifications.markRead": kind<RouterInputs["notifications"]["markRead"]>({
    label: () => "Mark a notification as read",
    taskId: () => undefined,
    apply: (i, k) => {
      k.each<Notices>("notifications.recent", (l) => l.map((n) => (n.id === i.notificationId ? { ...n, readAt: n.readAt ?? new Date() } : n)));
      k.each<{ count: number }>("notifications.getUnreadCount", (c) => ({ count: Math.max(0, c.count - 1) }));
      return { ok: true };
    },
  }),

  "notifications.markAllRead": kind<void>({
    label: () => "Mark notifications as read",
    taskId: () => undefined,
    apply: (_, k) => {
      k.each<Notices>("notifications.recent", (l) => l.map((n) => ({ ...n, readAt: n.readAt ?? new Date() })));
      k.each<{ count: number }>("notifications.getUnreadCount", () => ({ count: 0 }));
      return { count: 0 };
    },
  }),
};

export { Kept };
