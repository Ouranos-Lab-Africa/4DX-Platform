"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { create } from "zustand";
import { useMe } from "../app-state";
import type { Me } from "../types";
import { Grow, PouredTick } from "../motion";
import { Avatar, Badge, Button, cn, CountPill, Icon, IconButton, Progress, Switch } from "../ui";
import { LESSONS, PATHS, roleOf, type Btn, type Item, type Lesson, type LessonKey, type Scene } from "./lessons";

/** Learn by doing: a pretend 4DX where every step asks for one press. It never touches real data. */
export const usePractice = create<{ lesson: LessonKey | null; run: number }>(() => ({ lesson: null, run: 0 }));
export const openPractice = (lesson: LessonKey) => usePractice.setState((s) => ({ lesson, run: s.run + 1 }));
const close = () => usePractice.setState({ lesson: null });

// ─── Which lessons this person has finished, kept on this device ────────────

const listeners = new Set<() => void>();
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};
const keyOf = (me: Me | undefined) => `4dx.lessons.${me?.id}`;
const read = (me: Me | undefined) => {
  try {
    return localStorage.getItem(keyOf(me)) ?? "";
  } catch {
    return "";
  }
};
export function useLessonsDone(me: Me | undefined) {
  const saved = useSyncExternalStore(subscribe, () => read(me), () => "");
  return new Set(saved.split(",").filter(Boolean));
}
function finish(me: Me, lesson: LessonKey) {
  try {
    localStorage.setItem(keyOf(me), [...new Set([...read(me).split(",").filter(Boolean), lesson])].join(","));
  } catch {}
  listeners.forEach((l) => l());
}
/** The first lesson on this person's list that they haven't done. */
export function nextLesson(me: Me, done: Set<string>, after?: LessonKey): LessonKey | null {
  const path = PATHS[roleOf(me)];
  const from = after && path.includes(after) ? path.indexOf(after) + 1 : 0;
  return [...path.slice(from), ...path.slice(0, from)].find((k) => k !== after && !done.has(k)) ?? null;
}

// ─── The pretend screen ─────────────────────────────────────────────────────

const RING = "practice-ring relative z-[1] rounded-lg outline-3 outline-offset-2 outline-amber-400";

/** The one thing to press. Anything else on the screen only looks like the real thing. */
function Spot({ on, className, label, children }: { on?: boolean; className?: string; label?: string; children: React.ReactNode }) {
  if (!on) return <span className={className}>{children}</span>;
  return (
    <button type="button" data-press aria-label={label} className={cn(className, RING, "cursor-pointer text-left")}>
      {children}
    </button>
  );
}

function Btns({ list, end }: { list: Btn[]; end?: boolean }) {
  return (
    <div className={cn("flex flex-wrap gap-2", end && "justify-end")}>
      {list.map((b) => (
        <Button
          key={b.label}
          type="button"
          size="sm"
          icon={b.icon}
          tabIndex={b.press ? 0 : -1}
          data-press={b.press}
          variant={b.look === "danger" ? "primary" : (b.look ?? "secondary")}
          className={cn(b.press && RING, b.look === "danger" && "bg-red-700!")}
        >
          {b.label}
        </Button>
      ))}
    </div>
  );
}

const CARD = "rounded-xl border border-zinc-200 bg-white";
const STATE = {
  todo: ["radio_button_unchecked", "text-zinc-500"],
  done: ["check_circle", "text-emerald-600"],
  stuck: ["block", "text-red-600"],
  waiting: ["hourglass_top", "text-amber-600"],
} as const;

function Line({ i }: { i: Item }) {
  switch (i.is) {
    case "heading":
      return (
        <p className="flex items-center gap-2 pt-1 text-[13px] font-semibold text-zinc-900">
          {i.text}
          {i.count && <CountPill tone="amber">{i.count}</CountPill>}
        </p>
      );
    case "text":
      return <p className="text-[13px] text-zinc-600">{i.text}</p>;
    case "says":
      return (
        <div className="flex gap-2">
          <Avatar name={i.who} size="sm" />
          <p className="text-[13px] text-zinc-800">
            <span className="block text-xs text-zinc-500">{i.who}</span>
            {i.text}
          </p>
        </div>
      );
    case "task": {
      const [icon, colour] = STATE[i.state ?? "todo"];
      const red = i.state === "stuck" || i.tags?.some(([, t]) => t === "red");
      return (
        <div className={cn(CARD, "space-y-2 px-3 py-2.5", red && "border-red-200 bg-red-50! shadow-[inset_3px_0_0_var(--color-red-500)]")}>
          <div className="flex items-start gap-2.5">
            <Spot on={i.pressCircle} label={i.state === "done" ? "Mark as not done" : "Mark as done"} className="flex rounded-full!">
              <Icon name={icon} filled={i.state === "done"} className={cn("text-[22px]", colour)} />
            </Spot>
            <Spot on={i.press} className="block min-w-0 flex-1">
              <span className={cn("block text-sm font-medium text-zinc-900", i.state === "done" && "text-zinc-500 line-through")}>{i.name}</span>
              <span className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-zinc-500">
                {i.who && (
                  <span className="inline-flex items-center gap-1">
                    <Avatar name={i.who} size="sm" /> {i.who}
                  </span>
                )}
                {i.tags?.map(([text, tone]) => (
                  <Badge key={text} tone={tone}>
                    {text}
                  </Badge>
                ))}
                {i.notes?.map((n) => <span key={n}>{n}</span>)}
              </span>
            </Spot>
          </div>
          {i.buttons && <Btns list={i.buttons} end />}
        </div>
      );
    }
    case "target":
      return (
        <div className={cn(CARD, "flex items-center gap-3 px-3 py-2.5")}>
          <Spot on={i.press} className="block min-w-0 flex-1">
            <span className="flex justify-between gap-3 text-sm">
              <span className="font-medium text-zinc-900">{i.name}</span>
              <span className="text-zinc-600">
                <b className="font-semibold text-zinc-900">{i.now}</b> of {i.of} {i.unit}
              </span>
            </span>
            <Progress value={i.now / i.of} health={i.health} thin className="mt-1.5" />
            <span className="mt-1.5 flex justify-end">
              <Badge tone={i.health}>{i.tag}</Badge>
            </span>
          </Spot>
          {i.plus && (
            <Spot on={i.pressPlus} label="Add work you've already done" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-zinc-200">
              <Icon name="add" className="text-[20px] text-zinc-600" />
            </Spot>
          )}
        </div>
      );
    case "goal":
      return (
        <div className={cn(CARD, "p-4")}>
          <p className="flex items-start justify-between gap-2 text-[15px] font-semibold text-zinc-900">
            {i.name} <Badge tone={i.tag[1]}>{i.tag[0]}</Badge>
          </p>
          <div className="mb-2 mt-1 flex flex-wrap items-end justify-between gap-2">
            <p className="text-[13px] text-zinc-600">
              <b className="text-2xl font-semibold text-zinc-900">{i.now}</b> of {i.of} {i.unit} {i.by}
            </p>
            {i.button && <Btns list={[i.button]} />}
          </div>
          <Progress value={i.now / i.of} health="green" />
        </div>
      );
    case "add":
      return (
        <Spot on={i.press} className={cn(CARD, "flex w-full items-center gap-2 px-3 py-2.5 text-sm", i.text ? "text-zinc-900" : "text-zinc-400")}>
          <Icon name="add" className="text-[20px] text-zinc-400" />
          {i.text ?? "Add a task and press Enter"}
        </Spot>
      );
    case "buttons":
      return <Btns list={i.list} />;
    case "field":
      return (
        <div>
          <p className="mb-1 text-[13px] font-medium text-zinc-800">{i.label}</p>
          <Spot on={i.press} label={i.label} className={cn("block w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm", i.long ? "min-h-16" : "min-h-9.5", i.value ? "text-zinc-900" : "text-zinc-400")}>
            {i.value ?? (i.press ? "Press here" : "")}
          </Spot>
        </div>
      );
    case "choices":
      return (
        <div>
          {i.label && <p className="mb-1 text-[13px] font-medium text-zinc-800">{i.label}</p>}
          <div className="flex flex-wrap gap-1.5">
            {i.list.map((c) => (
              <Spot key={c.label} on={c.press} className={cn("inline-block rounded-lg border px-2.5 py-1.5 text-[13px] font-medium", c.on ? "border-zinc-900 bg-zinc-900 text-white" : "border-zinc-300 bg-white text-zinc-700")}>
                {c.label}
                {c.count && <CountPill tone="red" className="ml-1.5">{c.count}</CountPill>}
              </Spot>
            ))}
          </div>
        </div>
      );
    case "person":
      return (
        <div className={cn(CARD, "flex items-center gap-2 px-3 py-2")}>
          <Spot on={i.press} className="flex min-w-0 flex-1 items-center gap-2.5">
            <Avatar name={i.name} size="sm" />
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-medium text-zinc-900">{i.name}</span>
              {i.note && <span className="block text-xs text-zinc-500">{i.note}</span>}
            </span>
            {i.tag && <Badge tone={i.tag[1]}>{i.tag[0]}</Badge>}
            {i.came && <Switch checked readOnly tabIndex={-1} aria-label="Came" className="pointer-events-none" />}
          </Spot>
          {i.dots && (
            <Spot on={i.pressDots} label="More" className="flex h-8 w-8 items-center justify-center">
              <Icon name="more_horiz" className="text-[20px] text-zinc-600" />
            </Spot>
          )}
        </div>
      );
    case "yellow":
      return (
        <div className="space-y-2.5 rounded-xl border border-amber-300 bg-amber-50 px-3 py-3 shadow-[inset_3px_0_0_var(--color-amber-400)]">
          <p className="text-sm text-zinc-900">
            {i.text}
            {i.more && <span className="block text-[13px] text-zinc-600">{i.more}</span>}
          </p>
          <Btns list={i.buttons} end />
        </div>
      );
    case "pill":
      return (
        <Spot on={i.press} className={cn("inline-flex h-8 items-center gap-1.5 rounded-lg px-3 text-[13px] font-semibold", i.tone === "red" ? "bg-red-600 text-white" : "bg-amber-400 text-amber-950")}>
          <Icon name="block" className="text-[18px]" />
          {i.label}
        </Spot>
      );
    case "message":
      return (
        <Spot on={i.press} className="flex w-full gap-2.5 px-2 py-2">
          <span className={cn("mt-1.5 h-2 w-2 shrink-0 rounded-full", i.unread && "bg-sky-500")} />
          <span className="text-[13px] text-zinc-900">
            {i.text}
            {i.more && <span className="block text-xs text-zinc-500">{i.more}</span>}
          </span>
        </Spot>
      );
  }
}

const NAV = [
  ["Tasks", "checklist"],
  ["Progress", "trending_up"],
  ["Team", "groups"],
] as const;

function Screen({ scene }: { scene: Scene }) {
  const nav = scene.page === "Admin" ? ([["Progress", "trending_up"], ["Admin", "admin_panel_settings"]] as const) : NAV;
  const over = scene.over;
  return (
    <div className="relative flex min-h-[21rem] flex-col overflow-hidden rounded-xl border border-zinc-300 bg-zinc-50 sm:flex-row">
      <div className="order-last flex border-t border-zinc-200 bg-white p-1.5 sm:order-first sm:w-32 sm:shrink-0 sm:flex-col sm:gap-1 sm:border-r sm:border-t-0 sm:p-2">
        {nav.map(([name, icon]) => (
          <Spot key={name} on={scene.pressNav === name} className={cn("flex flex-1 flex-col items-center gap-0.5 rounded-lg px-2 py-1.5 text-[11px] font-medium sm:flex-none sm:flex-row sm:gap-2 sm:text-[13px]", scene.page === name ? "bg-zinc-100 text-zinc-900" : "text-zinc-500")}>
            <Icon name={icon} filled={scene.page === name} className="text-[20px]" />
            {name}
          </Spot>
        ))}
        {scene.page !== "Admin" && (
          <Spot on={scene.pressNew} className="flex flex-1 items-center justify-center gap-1 rounded-lg bg-zinc-900 px-2 py-2 text-[12px] font-medium text-white sm:mt-auto sm:flex-none">
            <Icon name="add" className="text-[17px]" />
            New task
          </Spot>
        )}
      </div>
      <div className="flex min-w-0 flex-1 flex-col p-3 sm:p-4">
        <div className="mb-3 flex items-center justify-between">
          <p className="text-lg font-semibold text-zinc-900">{scene.title}</p>
          <Spot on={scene.pressBell} label="Notifications" className="relative flex h-8 w-8 items-center justify-center">
            <Icon name="notifications" className="text-[21px] text-zinc-500" />
            {scene.bell ? <span className="absolute right-0.5 top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-600 px-1 text-[10px] font-semibold text-white">{scene.bell}</span> : null}
          </Spot>
        </div>
        <div className="space-y-2.5 pb-3">{scene.body.map((i, n) => <Line key={n} i={i} />)}</div>
        {scene.toast && (
          <p className="mx-auto mt-auto flex w-max max-w-full items-center gap-1.5 rounded-lg bg-zinc-900 px-3 py-2 text-[13px] text-white shadow-lg">
            <Icon name="check" className="text-[17px]" />
            {scene.toast}
          </p>
        )}
      </div>
      {over && (
        <div className={cn("absolute inset-0 z-[2] flex bg-zinc-900/40", over.is === "side" ? "justify-end" : over.is === "menu" ? "items-start justify-end p-3" : "items-center justify-center p-3")}>
          <div className={cn("flex max-h-full flex-col bg-white shadow-xl", over.is === "side" ? "h-full w-[88%] sm:w-[62%]" : "w-full max-w-sm rounded-xl")}>
            <p className="border-b border-zinc-100 px-4 py-2.5 text-[15px] font-semibold text-zinc-900">{over.title}</p>
            <div className={cn("flex-1 space-y-2.5 overflow-y-auto", over.is === "menu" ? "p-2" : "px-4 py-3")}>{over.body.map((i, n) => <Line key={n} i={i} />)}</div>
            {over.buttons && (
              <div className="border-t border-zinc-100 px-4 py-2.5">
                <Btns list={over.buttons} end />
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

const needsPress = (scene: Scene) => /"press[A-Za-z]*":(true|"\w+")/.test(JSON.stringify(scene));

// ─── The lesson ─────────────────────────────────────────────────────────────

export function Practice() {
  const { lesson, run } = usePractice();
  const { data: me } = useMe();
  if (!lesson || !me) return null;
  return <Playing key={`${lesson}${run}`} name={lesson} me={me} />;
}

function Playing({ name, me }: { name: LessonKey; me: Me }) {
  const lesson: Lesson = LESSONS[name];
  const [at, setAt] = useState(0);
  const [missed, setMissed] = useState(0);
  const box = useRef<HTMLDivElement>(null);
  const area = useRef<HTMLDivElement>(null);
  const over = at === lesson.steps.length;
  const step = lesson.steps[at];
  const press = !over && needsPress(step.scene);
  const done = useLessonsDone(me);
  const next = nextLesson(me, done, name);
  const go = (n: number) => {
    setMissed(0);
    setAt(n);
    if (n === lesson.steps.length) finish(me, name);
  };

  useEffect(() => {
    const { overflow } = document.body.style;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopImmediatePropagation();
      close();
    };
    window.addEventListener("keydown", onKey, true);
    return () => {
      document.body.style.overflow = overflow;
      window.removeEventListener("keydown", onKey, true);
    };
  }, []);
  // The thing to press is always in view, and Enter presses it.
  useEffect(() => {
    const target = area.current?.querySelector<HTMLElement>("[data-press]");
    (target ?? box.current)?.focus({ preventScroll: true });
    target?.scrollIntoView({ block: "center" });
  }, [at]);

  const tap = (e: React.MouseEvent) => {
    if ((e.target as HTMLElement).closest("[data-press]")) go(at + 1);
    else if (press) setMissed((m) => m + 1);
  };

  return (
    <div className="fixed inset-0 z-[72] flex items-end justify-center bg-zinc-900/60 sm:items-center sm:p-5" role="dialog" aria-modal aria-label={`Practice: ${lesson.title}`}>
      <div ref={box} tabIndex={-1} className="flex max-h-[96dvh] w-full max-w-2xl flex-col rounded-t-2xl bg-white shadow-2xl outline-none sm:rounded-2xl">
        <Grow name="practice" />
        <div className="flex items-center justify-between gap-3 px-5 pt-3.5">
          <p className="text-[13px] text-zinc-600">
            <span className="font-semibold text-zinc-900">{lesson.title}</span>
            {!over && ` · Step ${at + 1} of ${lesson.steps.length}`}
          </p>
          <IconButton icon="close" label="Close practice" className="-mr-2" onClick={close} />
        </div>
        <div className="mx-5 mt-1 h-1.5 overflow-hidden rounded-full bg-zinc-100">
          <div className="h-full rounded-full bg-zinc-900 transition-[width]" style={{ width: `${(at / lesson.steps.length) * 100}%` }} />
        </div>

        {over ? (
          <div className="flex flex-col items-center px-6 py-10 text-center">
            <PouredTick className="h-14 w-14" />
            <h2 className="mt-3 text-xl font-semibold text-zinc-900">You did it!</h2>
            <p className="mt-2 max-w-md text-[15px] leading-relaxed text-zinc-700">{lesson.learned}</p>
            {!next && <p className="mt-3 text-sm text-zinc-600">That was the last lesson on your list. You&apos;re ready.</p>}
          </div>
        ) : (
          <div className="overflow-y-auto px-5 pb-1 pt-3">
            <div aria-live="polite">
              <p className="text-[17px] font-medium leading-snug text-zinc-900">{step.say}</p>
              {step.why && <p className="mt-1.5 text-sm leading-relaxed text-zinc-600">{step.why}</p>}
            </div>
            <div ref={area} className="mt-3.5" onClick={tap}>
              <Screen scene={step.scene} />
            </div>
            <p className={cn("mt-2 text-center text-[13px]", missed ? "font-medium text-amber-800" : "text-zinc-500")}>{missed ? "Not that one. Press the part with the yellow ring." : "This is just practice. Nothing here is real."}</p>
          </div>
        )}

        <div className="flex items-center justify-between gap-2 px-5 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3">
          {at > 0 ? <Button onClick={() => go(over ? 0 : at - 1)}>{over ? "Do it again" : "Back"}</Button> : <span />}
          {over ? (
            next ? (
              <Button variant="primary" onClick={() => openPractice(next)}>
                Next: {LESSONS[next].title}
              </Button>
            ) : (
              <Button variant="primary" onClick={close}>
                Close
              </Button>
            )
          ) : press ? (
            <Button variant="ghost" onClick={() => go(at + 1)}>
              Do it for me
            </Button>
          ) : (
            <Button variant="primary" onClick={() => go(at + 1)}>
              {at === lesson.steps.length - 1 ? "Finish" : "Next"}
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
