"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { create } from "zustand";
import { useQueryClient } from "@tanstack/react-query";
import { trpc } from "../trpc";
import { useMe, useTaskUi } from "../app-state";
import { dueLabel, STATUS_META } from "../format";
import { Grow } from "../motion";
import { useSync } from "../offline/sync";
import type { TaskItem } from "../types";
import { Avatar, Badge, cn, Icon, Spinner, useEscape } from "../ui";

export const useSearch = create<{ open: boolean; setOpen: (open: boolean) => void }>((set) => ({ open: false, setOpen: (open) => set({ open }) }));

/** Just an icon until it's needed. Pressed, it opens out into the box, and closes back up again. */
export function SearchBar({ compact }: { compact?: boolean }) {
  const { open, setOpen } = useSearch();
  const place = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const goBack = useRef(false);
  const [mac, setMac] = useState(false);
  const [room, setRoom] = useState<{ right: number; width: number } | null>(null);
  const lift = useKeyboard(Boolean(compact && room));
  useEffect(() => setMac(/Mac|iPhone|iPad/.test(navigator.userAgent)), []);
  // There's one of these for phones and one for computers; only the one on screen opens.
  useEffect(() => {
    const at = place.current?.getBoundingClientRect();
    setRoom(open && at?.width ? (compact ? { right: 0, width: 0 } : { right: 0, width: Math.min(440, at.right - 270) }) : null);
  }, [open, compact]);
  useEffect(() => {
    if (compact) return;
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen(true);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [compact, setOpen]);
  const close = () => setOpen(false);
  useEscape(Boolean(room), () => {
    goBack.current = true;
    close();
  });
  useEffect(() => {
    if (!room) {
      if (goBack.current) button.current?.focus();
      goBack.current = false;
      return;
    }
    const outside = (e: PointerEvent) => !place.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener("pointerdown", outside);
    return () => document.removeEventListener("pointerdown", outside);
  }, [room, setOpen]);

  // On a phone it opens at the bottom, by your thumb, just above the keyboard.
  if (compact)
    return (
      <div ref={place} data-tour="search">
        <button ref={button} onClick={() => setOpen(true)} aria-label="Search tasks" title="Search tasks" className="flex h-9 w-9 items-center justify-center rounded-lg text-zinc-600">
          <Icon name="search" className="text-[22px]" />
        </button>
        {room && (
          <>
            <div aria-hidden className="fixed inset-0 bg-shade/40" onPointerDown={(e) => { e.preventDefault(); close(); }} />
            <div role="dialog" aria-label="Search tasks" data-noswipe style={{ bottom: `calc(${lift}px + ${lift ? "0.5rem" : "0.75rem + env(safe-area-inset-bottom)"})` }} className="fixed inset-x-3">
              <div className="relative h-13 rounded-full border border-zinc-900 bg-white pl-1.5 pr-1.5 shadow-xl">
                <Grow />
                <Icon name="search" className="pointer-events-none absolute left-4 top-3.5 text-[22px] text-zinc-600" />
                <Search onDone={close} above room={lift} />
              </div>
            </div>
          </>
        )}
      </div>
    );
  return (
    <div ref={place} data-tour="search" className={"relative h-9 w-21"}>
      <div
        role={room ? "dialog" : undefined}
        aria-label={room ? "Search tasks" : undefined}
        style={{ right: room?.right ?? 0, width: room?.width ?? "100%" }}
        className={cn(
          "absolute top-0 h-9 rounded-lg border bg-white transition-[width,right,border-color] duration-300 ease-[cubic-bezier(.2,.9,.25,1)] motion-reduce:transition-none",
          room ? "z-30 border-zinc-900" : "border-zinc-300 hover:border-zinc-500",
        )}
      >
        <Icon name="search" className="pointer-events-none absolute left-2 top-1.5 text-[20px] text-zinc-600" />
        {room ? (
          <Search onDone={close} />
        ) : (
          <button ref={button} onClick={() => setOpen(true)} aria-label="Search tasks" title="Search tasks" className="absolute inset-0 flex items-center justify-end rounded-lg pr-2.5">
            <kbd className="font-sans text-[11px] text-zinc-500">{mac ? "⌘ K" : "Ctrl K"}</kbd>
          </button>
        )}
      </div>
    </div>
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

/** How much of the bottom of the screen the phone's keyboard covers. */
function useKeyboard(on: boolean) {
  const [height, setHeight] = useState(0);
  useEffect(() => {
    const seen = window.visualViewport;
    if (!on || !seen) return setHeight(0);
    const look = () => setHeight(Math.max(0, Math.round(window.innerHeight - seen.height - seen.offsetTop)));
    look();
    seen.addEventListener("resize", look);
    seen.addEventListener("scroll", look);
    return () => {
      seen.removeEventListener("resize", look);
      seen.removeEventListener("scroll", look);
    };
  }, [on]);
  return height;
}

function Search({ onDone, above, room = 0 }: { onDone: () => void; /** What it finds goes above the box. */ above?: boolean; room?: number }) {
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
    <>
      <div className="flex h-full items-center overflow-hidden pl-9 pr-1">
        <input
          autoFocus
          type="search"
          aria-label="Search tasks"
          value={text}
          placeholder="A word, or someone's name"
          className={cn("h-full min-w-0 flex-1 bg-transparent focus:outline-none", above ? "text-base" : "text-sm")}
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
        <button onClick={onDone} aria-label="Close search" className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-zinc-500 hover:bg-zinc-100">
          <Icon name="close" className="text-[18px]" />
        </button>
      </div>
      <div style={above ? { maxHeight: `calc(100dvh - ${room}px - 9rem)` } : undefined} className={cn("absolute inset-x-0 overflow-y-auto border border-zinc-200 bg-white p-1.5 shadow-lg", above ? "bottom-full mb-2 rounded-2xl" : "top-full mt-1.5 max-h-[min(28rem,70dvh)] rounded-xl")}>
        <Grow />
        {q.length < 2 && <p className="px-2 py-4 text-center text-[13px] text-zinc-500">Type two letters or more. Finished tasks are searched too.</p>}
        {q.length >= 2 && tasks.length === 0 && !found.isFetching && <p className="px-2 py-4 text-center text-[13px] text-zinc-500">Nothing found for “{q}”. Try one shorter word, or the name of the person doing it.</p>}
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
        {!online && q.length >= 2 && <p className="px-2 py-2 text-xs text-zinc-500">You&apos;re offline, so this only looks through tasks kept on this device.</p>}
      </div>
    </>
  );
}
