"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { create } from "zustand";
import { useQueryClient } from "@tanstack/react-query";
import { trpc } from "../trpc";
import { useMe, useTaskUi } from "../app-state";
import { dueLabel, STATUS_META } from "../format";
import { useSync } from "../offline/sync";
import type { TaskItem } from "../types";
import { Avatar, Badge, cn, Icon, Modal, Spinner } from "../ui";

export const useSearch = create<{ open: boolean; setOpen: (open: boolean) => void }>((set) => ({ open: false, setOpen: (open) => set({ open }) }));

export function SearchButton({ compact }: { compact?: boolean }) {
  const setOpen = useSearch((s) => s.setOpen);
  const [mac, setMac] = useState(false);
  useEffect(() => setMac(/Mac|iPhone|iPad/.test(navigator.userAgent)), []);
  if (compact)
    return (
      <button onClick={() => setOpen(true)} aria-label="Search tasks" data-tour="search" className="flex h-9 w-9 items-center justify-center rounded-lg text-zinc-600 hover:bg-zinc-100">
        <Icon name="search" className="text-[22px]" />
      </button>
    );
  return (
    <button onClick={() => setOpen(true)} data-tour="search" className="flex h-9 w-56 items-center gap-2 rounded-lg border border-zinc-300 bg-white px-2.5 text-[13px] text-zinc-500 hover:border-zinc-500">
      <Icon name="search" className="text-[18px]" />
      <span className="flex-1 text-left">Search tasks</span>
      <kbd className="font-sans text-[11px] text-zinc-400">{mac ? "⌘ K" : "Ctrl K"}</kbd>
    </button>
  );
}

export function SearchDialog() {
  const { open, setOpen } = useSearch();
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen(true);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [setOpen]);
  return (
    <Modal open={open} onClose={() => setOpen(false)} title="Search tasks" savesAsYouGo>
      <Search onDone={() => setOpen(false)} />
    </Modal>
  );
}

/** What's on the device, for when the server can't be asked. */
function useKeptTasks(q: string, on: boolean) {
  const client = useQueryClient();
  return useMemo(() => {
    if (!on || q.length < 2) return [];
    const all = new Map<string, TaskItem>();
    for (const [, list] of client.getQueriesData<TaskItem[]>({ queryKey: [["tasks", "list"]] })) for (const t of list ?? []) all.set(t.id, t);
    for (const [, home] of client.getQueriesData<{ tasks: TaskItem[] }>({ queryKey: [["home", "get"]] })) for (const t of home?.tasks ?? []) all.set(t.id, t);
    const words = q.toLowerCase().split(/\s+/);
    return [...all.values()].filter((t) => words.every((w) => `${t.title} ${t.description ?? ""} ${t.assignee.name}`.toLowerCase().includes(w))).slice(0, 20);
  }, [client, q, on]);
}

function Search({ onDone }: { onDone: () => void }) {
  const { data: me } = useMe();
  const openTask = useTaskUi((s) => s.openTask);
  const online = useSync((s) => s.online);
  const [text, setText] = useState("");
  const [q, setQ] = useState("");
  const [at, setAt] = useState(0);
  const listRef = useRef<HTMLUListElement>(null);
  useEffect(() => {
    const id = setTimeout(() => setQ(text.trim()), 200);
    return () => clearTimeout(id);
  }, [text]);
  const found = trpc.tasks.search.useQuery({ q }, { enabled: online && q.length >= 2, placeholderData: (was) => was, refetchInterval: false });
  const kept = useKeptTasks(q, !online);
  const tasks = q.length < 2 ? [] : online ? (found.data ?? []) : kept;
  const chosen = Math.min(at, tasks.length - 1);

  const go = (id: string) => {
    onDone();
    openTask(id);
  };
  const move = (to: number) => {
    setAt(to);
    listRef.current?.children[to]?.scrollIntoView({ block: "nearest" });
  };

  return (
    <div>
      <div className="unroll flex items-center gap-2 rounded-lg border border-zinc-300 px-3 focus-within:border-zinc-900">
        <Icon name="search" className="unroll-icon text-[20px] text-zinc-400" />
        <input
          autoFocus
          type="search"
          aria-label="Search tasks"
          value={text}
          placeholder="A word, or someone's name"
          className="unroll-text h-11 min-w-0 flex-1 bg-transparent text-sm focus:outline-none"
          onChange={(e) => {
            setText(e.target.value);
            setAt(0);
          }}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") move(Math.min(chosen + 1, tasks.length - 1));
            else if (e.key === "ArrowUp") move(Math.max(chosen - 1, 0));
            else if (e.key === "Enter" && tasks[chosen]) go(tasks[chosen].id);
            else return;
            e.preventDefault();
          }}
        />
        {found.isFetching && <Spinner />}
      </div>
      <div className="mt-3 min-h-40">
        {q.length < 2 && <p className="px-1 py-6 text-center text-[13px] text-zinc-500">Type two letters or more. Finished tasks are searched too.</p>}
        {q.length >= 2 && tasks.length === 0 && !found.isFetching && <p className="px-1 py-6 text-center text-[13px] text-zinc-500">Nothing found for “{q}”.</p>}
        <ul ref={listRef}>
          {tasks.map((t, i) => {
            const due = dueLabel(t.deadline, t.status === "DONE");
            const meta = STATUS_META[t.status];
            return (
              <li key={t.id}>
                <button onClick={() => go(t.id)} onMouseMove={() => setAt(i)} className={cn("flex w-full items-center gap-3 rounded-lg px-2.5 py-2 text-left", i === chosen && "bg-zinc-100")}>
                  <Icon name={meta.icon} filled={t.status === "DONE"} className={cn("text-[20px]", t.status === "DONE" ? "text-emerald-600" : t.status === "BLOCKED" ? "text-red-600" : "text-zinc-400")} />
                  <span className="min-w-0 flex-1">
                    <span className={cn("block truncate text-sm text-zinc-900", t.status === "DONE" && "text-zinc-500")}>{t.title}</span>
                    <span className="flex items-center gap-1.5 text-xs text-zinc-500">
                      <Avatar name={t.assignee.name} size="sm" />
                      {t.assignee.id === me?.id ? "You" : t.assignee.name}
                    </span>
                  </span>
                  {t.status === "BLOCKED" ? <Badge tone="red">Stuck</Badge> : due && t.status !== "DONE" && <Badge tone={due.tone}>{due.text}</Badge>}
                </button>
              </li>
            );
          })}
        </ul>
        {!online && q.length >= 2 && <p className="px-1 pt-3 text-xs text-zinc-500">You&apos;re offline, so this only looks through tasks kept on this device.</p>}
      </div>
    </div>
  );
}
