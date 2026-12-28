"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { create } from "zustand";
import { useQueryClient } from "@tanstack/react-query";
import { findIn, match } from "@/server/find";
import { trpc } from "../trpc";
import { useGoalUi, useMe, useMeasureUi, useTaskUi } from "../app-state";
import { dueLabel, fmtDate, fmtNumber, fmtUnit, STATUS_META, timeAgo } from "../format";
import { answersFor, answerWords, placesFor, placeWords } from "../places";
import { roleLabel } from "../people";
import { useOpenNotice } from "./notices";
import { openPerson } from "./people";
import { Grow } from "../motion";
import { useSync } from "../offline/sync";
import type { RouterOutputs, TaskItem } from "../types";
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
        <button ref={button} onClick={() => setOpen(true)} aria-label="Search" title="Search" className="flex h-9 w-9 items-center justify-center rounded-lg text-zinc-600">
          <Icon name="search" className="text-[22px]" />
        </button>
        {room && (
          <>
            <div aria-hidden className="fixed inset-0 bg-shade/40" onPointerDown={(e) => { e.preventDefault(); close(); }} />
            <div role="dialog" aria-label="Search" data-noswipe style={{ bottom: `calc(${lift}px + ${lift ? "0.5rem" : "0.75rem + env(safe-area-inset-bottom)"})` }} className="fixed inset-x-3">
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
        aria-label={room ? "Search" : undefined}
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
          <button ref={button} onClick={() => setOpen(true)} aria-label="Search" title="Search" className="absolute inset-0 flex items-center justify-end rounded-lg pr-2.5">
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
    return findIn([...all.values()], q, (t) => ({ text: [t.title, t.description, t.assignee.name, t.createdBy.name], facts: [t.leadMeasure?.name, t.wig?.title, STATUS_META[t.status].label] })).map((h) => h.item).slice(0, 20);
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

/** One line in what search finds. */
type Hit = { key: string; look: React.ReactNode; title: string; sub?: React.ReactNode; right?: React.ReactNode; dim?: boolean; go: () => void };
type Group = { name: string; score: number; /** Only a likely spelling slip. */ guess: boolean; hits: Hit[] };
const FEW = 4;

function useGroups(q: string, online: boolean): { groups: Group[]; busy: boolean; failed: boolean } {
  const { data: me } = useMe();
  const router = useRouter();
  const openTask = useTaskUi((s) => s.openTask);
  const openGoal = useGoalUi((s) => s.openGoal);
  const openMeasure = useMeasureUi((s) => s.openMeasure);
  const openNotice = useOpenNotice();
  const utils = trpc.useUtils();
  const markRead = trpc.notifications.markRead.useMutation({ onSuccess: () => utils.notifications.invalidate() });
  const on = q.length >= 2;
  const asked = trpc.search.all.useQuery({ q }, { enabled: online && on, placeholderData: (was) => was, refetchInterval: false });
  const kept = useKeptTasks(q, !online);
  if (!me || !on) return { groups: [], busy: false, failed: false };

  const icon = (name: string, look = "text-zinc-500", filled?: boolean) => <Icon name={name} filled={filled} className={cn("text-[20px]", look)} />;
  const found: Partial<RouterOutputs["search"]["all"]> = online ? (asked.data ?? {}) : {};
  const tasks: (TaskItem & { guess?: boolean; titleHit?: boolean; said?: { by: string; body: string } | null })[] = online ? (found.tasks ?? []) : kept;

  // A page's own name counts for more than a word that only hints at it.
  const byName = (p: { name: string }) => match(q, { text: [p.name] });
  const places = findIn(placesFor(me), q, placeWords).sort((a, b) => byName(b.item) - byName(a.item));
  const named = places.length > 0 && byName(places[0].item) >= 4;
  const answers = findIn(answersFor(me), q, answerWords);
  const company = (team: string | null) => team ?? "Company";

  const groups: Group[] = [
    {
      name: "Pages and settings",
      score: named ? 6 : 3.5,
      guess: places[0]?.score === 1,
      hits: places.map(({ item: p }) => ({ key: p.name, look: icon(p.icon), title: p.name, sub: p.about, go: () => (typeof p.go === "string" ? router.push(p.go) : p.go()) })),
    },
    {
      name: "People",
      score: found.people?.[0]?.score ?? 0,
      guess: found.people?.[0]?.score === 1,
      hits: (found.people ?? []).map((p) => ({
        key: p.id,
        look: <Avatar name={p.name} size="sm" />,
        title: p.id === me.id ? `${p.name} (you)` : p.name,
        sub: [p.off ? "Switched off" : roleLabel(p), p.teams.map((t) => t.name).join(", "), p.email].filter(Boolean).join(" · "),
        dim: p.off,
        go: () => (p.off ? router.push(`/dashboard/admin?find=${encodeURIComponent(p.email)}`) : openPerson(p.id)),
      })),
    },
    {
      name: "Tasks",
      score: tasks.length === 0 ? 0 : tasks[0].titleHit === false ? 3 : 4.5,
      guess: Boolean(tasks[0]?.guess),
      hits: tasks.map((t) => {
        const due = dueLabel(t.deadline, t.status === "DONE");
        const who = t.assignee.id === me.id ? "You" : t.assignee.name;
        return {
          key: t.id,
          look: icon(STATUS_META[t.status].icon, t.status === "DONE" ? "text-emerald-600" : t.status === "BLOCKED" ? "text-red-600" : "text-zinc-400", t.status === "DONE"),
          title: t.title,
          sub: t.said ? `${who} · ${t.said.by} wrote: ${t.said.body}` : who,
          right: t.status === "BLOCKED" ? <Badge tone="red">Stuck</Badge> : due && t.status !== "DONE" && <Badge tone={due.tone}>{due.text}</Badge>,
          dim: t.status === "DONE",
          go: () => openTask(t.id),
        };
      }),
    },
    {
      name: "Goals and targets",
      score: Math.max(found.goals?.[0]?.score ?? 0, found.targets?.[0]?.score ?? 0),
      guess: Math.max(found.goals?.[0]?.score ?? 0, found.targets?.[0]?.score ?? 0) === 1,
      hits: [
        ...(found.goals ?? []).map((g) => ({
          score: g.score,
          key: g.id,
          look: icon("flag"),
          title: g.title,
          sub: `${company(g.team)} · ${fmtNumber(g.now)} of ${fmtNumber(g.to)} ${fmtUnit(g.to, g.unit)} · ${g.status === "ACTIVE" ? `by ${fmtDate(g.deadline)}` : g.status === "ACHIEVED" ? "reached" : g.status === "MISSED" ? "missed" : "closed"}`,
          dim: g.status !== "ACTIVE",
          go: () => openGoal(g.id),
        })),
        ...(found.targets ?? []).map((m) => ({
          score: m.score,
          key: m.id,
          look: icon("target"),
          title: m.name,
          sub: `${company(m.team)} · ${fmtNumber(m.target)} ${fmtUnit(m.target, m.unit)} a week${m.each ? " each" : ""}`,
          go: () => openMeasure({ leadMeasureId: m.id }),
        })),
      ].sort((a, b) => b.score - a.score),
    },
    {
      name: "Teams",
      score: found.teams?.[0]?.score ?? 0,
      guess: found.teams?.[0]?.score === 1,
      hits: (found.teams ?? []).map((t) => ({ key: t.id, look: icon("groups"), title: t.name, sub: [`${t.size} ${t.size === 1 ? "person" : "people"}`, t.lead && `led by ${t.lead}`].filter(Boolean).join(" · "), go: () => router.push(me.isOrgLeader || me.teams.some((m) => m.id === t.id) ? `/dashboard/team?team=${t.id}` : "/dashboard/admin?tab=teams") })),
    },
    {
      name: "Past meetings",
      score: (found.meetings?.[0]?.score ?? 0) - 1.2,
      guess: found.meetings?.[0]?.score === 1,
      hits: (found.meetings ?? []).map((m) => ({
        key: m.id,
        look: icon("event"),
        title: `${m.name} meeting, ${fmtDate(m.startedAt)}`,
        sub: m.notes ?? `${m.people} ${m.people === 1 ? "person" : "people"} came`,
        go: () => router.push(me.isAdmin && !me.teams.some((t) => t.id === m.teamId) ? "/dashboard/admin?tab=teams" : `/dashboard/team?team=${m.teamId ?? "leadership"}`),
      })),
    },
    {
      name: "Messages",
      score: (found.messages?.[0]?.score ?? 0) - 1.4,
      guess: found.messages?.[0]?.score === 1,
      hits: (found.messages ?? []).map((n) => ({
        key: n.id,
        look: icon("notifications"),
        title: n.title,
        sub: [timeAgo(n.createdAt), n.body?.split("\n")[0]].filter(Boolean).join(" · "),
        go: () => {
          if (!n.read) markRead.mutate({ notificationId: n.id });
          openNotice(n);
        },
      })),
    },
    {
      name: "Help",
      score: (answers[0]?.score ?? 0) - 1.6,
      guess: answers[0]?.score === 1,
      hits: answers.slice(0, 20).map(({ item: h }) => ({ key: h.q, look: icon("help"), title: h.q, sub: h.a, go: () => router.push(`/dashboard/guide?q=${encodeURIComponent(h.q)}`) })),
    },
  ];
  // Guesses at a misspelt word only help when nothing matches it as typed.
  const some = groups.filter((g) => g.hits.length > 0);
  const sure = some.filter((g) => !g.guess);
  if (sure.length === 0) for (const g of some) g.score = g.name === "People" ? 3 : g.name === "Tasks" ? 2 : 1;
  return { groups: (sure.length ? sure : some).sort((a, b) => b.score - a.score), busy: asked.isFetching, failed: online && asked.isError };
}

function Search({ onDone, above, room = 0 }: { onDone: () => void; /** What it finds goes above the box. */ above?: boolean; room?: number }) {
  const online = useSync((s) => s.online);
  const [text, setText] = useState("");
  const [q, setQ] = useState("");
  const [at, setAt] = useState(0);
  const [wide, setWide] = useState<string[]>([]);
  const listRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const id = setTimeout(() => setQ(text.trim()), 120);
    return () => clearTimeout(id);
  }, [text]);
  const { groups, busy, failed } = useGroups(q, online);
  const shown = groups.map((g) => ({ ...g, all: g.hits.length, hits: wide.includes(g.name) || groups.length === 1 ? g.hits : g.hits.slice(0, FEW) }));
  const flat = shown.flatMap((g) => g.hits);
  const chosen = Math.min(at, flat.length - 1);

  const go = (hit: Hit) => {
    onDone();
    hit.go();
  };
  const move = (to: number) => {
    setAt(to);
    listRef.current?.querySelectorAll("[data-hit]")[to]?.scrollIntoView({ block: "nearest" });
  };
  let n = -1;

  return (
    <>
      <div className="flex h-full items-center overflow-hidden pl-9 pr-1">
        <input
          autoFocus
          type="search"
          aria-label="Search"
          value={text}
          placeholder="Search anything"
          className={cn("h-full min-w-0 flex-1 bg-transparent focus:outline-none", above ? "text-base" : "text-sm")}
          onChange={(e) => {
            setText(e.target.value);
            setAt(0);
            setWide([]);
          }}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") move(Math.min(chosen + 1, flat.length - 1));
            else if (e.key === "ArrowUp") move(Math.max(chosen - 1, 0));
            // Not while it's still catching up with what was typed: that would open the wrong thing.
            else if (e.key === "Enter" && flat[chosen] && q === text.trim()) go(flat[chosen]);
            else return;
            e.preventDefault();
          }}
        />
        {busy && <Spinner />}
        <button onClick={onDone} aria-label="Close search" className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-zinc-500 hover:bg-zinc-100">
          <Icon name="close" className="text-[18px]" />
        </button>
      </div>
      <div ref={listRef} style={above ? { maxHeight: `calc(100dvh - ${room}px - 9rem)` } : undefined} className={cn("absolute inset-x-0 overflow-y-auto border border-zinc-200 bg-white p-1.5 shadow-lg", above ? "bottom-full mb-2 rounded-2xl" : "top-full mt-1.5 max-h-[min(34rem,75dvh)] rounded-xl")}>
        <Grow />
        {q.length < 2 && <p className="px-2 py-4 text-center text-[13px] text-zinc-500">Type two letters or more. You can look for people, tasks, goals, teams, messages, settings and help.</p>}
        {q.length >= 2 && flat.length === 0 && !busy && !failed && <p className="px-2 py-4 text-center text-[13px] text-zinc-500">Nothing found for “{q}”. Try one shorter word.</p>}
        {shown.map((g) => (
          <section key={g.name} aria-label={g.name}>
            <h3 className="px-2.5 pb-1 pt-2 text-xs font-medium text-zinc-500">{g.name}</h3>
            <ul>
              {g.hits.map((hit) => {
                const i = ++n;
                return (
                  <li key={hit.key}>
                    <button data-hit onClick={() => go(hit)} onMouseMove={() => setAt(i)} className={cn("flex w-full items-center gap-3 rounded-lg px-2.5 py-2 text-left", i === chosen && "bg-zinc-100")}>
                      <span className="flex w-6 shrink-0 justify-center">{hit.look}</span>
                      <span className="min-w-0 flex-1">
                        <span className={cn("block truncate text-sm", hit.dim ? "text-zinc-500" : "text-zinc-900")}>{hit.title}</span>
                        {hit.sub && <span className="block truncate text-xs text-zinc-500">{hit.sub}</span>}
                      </span>
                      {hit.right}
                    </button>
                  </li>
                );
              })}
            </ul>
            {g.all > g.hits.length && (
              <button onClick={() => setWide([...wide, g.name])} className="rounded-lg px-2.5 py-1.5 text-[13px] font-medium text-zinc-600 hover:text-zinc-900">
                Show {g.all - g.hits.length} more
              </button>
            )}
          </section>
        ))}
        {failed && <p className="px-2 py-2 text-xs text-zinc-500">Couldn&apos;t reach 4DX, so some things may be missing. Try again in a moment.</p>}
        {!online && q.length >= 2 && <p className="px-2 py-2 text-xs text-zinc-500">You&apos;re offline, so this only looks through pages, help and the tasks kept on this device.</p>}
      </div>
    </>
  );
}
