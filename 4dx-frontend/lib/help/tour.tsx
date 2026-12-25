"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import Link from "next/link";
import { create } from "zustand";
import { useMe } from "../app-state";
import type { Me } from "../types";
import { Button, cn, Icon, IconButton } from "../ui";
import { LESSONS } from "./lessons";
import { watchLesson } from "./practice";
import { stepsFor, TOURS, type TourKey, type TourStep } from "./tours";

type ResolvedStep = TourStep & { missing?: boolean };

export const useTour = create<{
  pageKey: TourKey | null;
  active: TourKey | null;
  steps: ResolvedStep[];
  index: number;
  setPage: (key: TourKey | null) => void;
  start: (key: TourKey, me: Me) => void;
  go: (index: number) => void;
  stop: () => void;
}>((set) => ({
  pageKey: null,
  active: null,
  steps: [],
  index: 0,
  setPage: (pageKey) => set({ pageKey }),
  start: (key, me) => {
    const steps = stepsFor(key, me)
      .map((s): ResolvedStep => ({ ...s, missing: Boolean(s.target) && !findTarget(s.target) }))
      .filter((s) => !s.missing || s.absent);
    // On My Week, explain what is there before what might turn up later.
    if (key === "home") steps.sort((a, b) => Number(a.missing) - Number(b.missing));
    if (steps.length) set({ active: key, steps, index: 0 });
  },
  go: (index) => set({ index }),
  stop: () => set({ active: null, steps: [], index: 0 }),
}));

/** Pages call this so the Help button knows which walkthrough to run. */
export function useHelpPage(key: TourKey) {
  const setPage = useTour((s) => s.setPage);
  useEffect(() => {
    setPage(key);
    return () => setPage(null);
  }, [key, setPage]);
}

/** The first match that is actually on screen (the menu exists twice: desktop and phone). */
function findTarget(name: string | undefined): HTMLElement | null {
  if (!name) return null;
  for (const el of document.querySelectorAll<HTMLElement>(`[data-tour="${name}"]`)) {
    const r = el.getBoundingClientRect();
    if (r.width > 0 && r.height > 0) return el;
  }
  return null;
}

export function HelpButton({ tour, compact }: { tour?: TourKey; compact?: boolean }) {
  const { data: me } = useMe();
  const { pageKey, start } = useTour();
  const key = tour ?? pageKey;
  if (!me || !key) return null;
  const label = `Walk me through ${tour ? "this" : "this page"}`;
  return (
    <button
      type="button"
      onClick={() => start(key, me)}
      aria-label={label}
      title={label}
      className={cn(
        "inline-flex h-9 items-center justify-center gap-1.5 rounded-lg text-[13px] font-medium text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900",
        compact ? "w-9" : "border border-zinc-300 bg-white px-3",
      )}
    >
      <Icon name="help" className="text-[20px]" />
      {!compact && "Help"}
    </button>
  );
}

type Box = { top: number; left: number; width: number; height: number };
const GAP = 12;
const PAD = 6;

export function TourOverlay() {
  const { data: me } = useMe();
  const { active, steps, index, go, stop } = useTour();
  const step = steps[index];
  const cardRef = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState<Box | null>(null);
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);

  const measure = useCallback(() => {
    const el = step && !step.missing ? findTarget(step.target) : null;
    const card = cardRef.current;
    if (!card) return;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const phone = vw < 640;
    const cw = card.offsetWidth;
    const ch = card.offsetHeight;
    if (!el) {
      setBox(null);
      setPos({ top: phone ? vh - ch - 12 : Math.max(16, (vh - ch) / 2), left: (vw - cw) / 2 });
      return;
    }
    const r = el.getBoundingClientRect();
    const top = Math.max(r.top - PAD, 4);
    const left = Math.max(r.left - PAD, 4);
    const b = { top, left, width: Math.min(r.right + PAD, vw - 4) - left, height: Math.min(r.bottom + PAD, vh - 4) - top };
    setBox(b);
    const clampX = (x: number) => Math.max(12, Math.min(x, vw - cw - 12));
    const clampY = (y: number) => Math.max(12, Math.min(y, vh - ch - 12));
    const bottom = b.top + b.height;
    const right = b.left + b.width;
    if (bottom + GAP + ch <= vh - 8) setPos({ top: bottom + GAP, left: clampX(b.left) });
    else if (b.top - GAP - ch >= 8) setPos({ top: b.top - GAP - ch, left: clampX(b.left) });
    else if (right + GAP + cw <= vw - 8) setPos({ top: clampY(b.top), left: right + GAP });
    else if (b.left - GAP - cw >= 8) setPos({ top: clampY(b.top), left: b.left - GAP - cw });
    else setPos({ top: vh - ch - 12, left: clampX(right - cw - 12) });
  }, [step]);

  // Room to scroll the last section of a page clear of the card.
  useLayoutEffect(() => {
    if (!active) return;
    const main = document.querySelector("main");
    if (!main) return;
    main.style.paddingBottom = "65vh";
    return () => {
      main.style.paddingBottom = "";
    };
  }, [active]);

  // Bring the thing being explained into view, then keep the highlight on it.
  useLayoutEffect(() => {
    if (!active || !step) return;
    const el = step.missing ? null : findTarget(step.target);
    if (el) {
      const r = el.getBoundingClientRect();
      const tall = r.height > window.innerHeight * 0.55;
      const inPage = !el.closest("aside, nav, header");
      if (inPage) el.style.scrollMarginTop = "72px";
      el.scrollIntoView({ block: tall || window.innerWidth < 640 ? "start" : "center", inline: "nearest" });
    }
    measure();
    const id = setInterval(measure, 250);
    window.addEventListener("resize", measure);
    window.addEventListener("scroll", measure, true);
    return () => {
      clearInterval(id);
      window.removeEventListener("resize", measure);
      window.removeEventListener("scroll", measure, true);
    };
  }, [active, step, measure]);

  useEffect(() => {
    if (active) cardRef.current?.focus({ preventScroll: true });
  }, [active, index]);

  // Capture phase, so Escape closes the walkthrough and not the dialog under it.
  useEffect(() => {
    if (!active) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") stop();
      else if (e.key === "ArrowRight") go(Math.min(index + 1, steps.length - 1));
      else if (e.key === "ArrowLeft") go(Math.max(index - 1, 0));
      else return;
      e.preventDefault();
      e.stopImmediatePropagation();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [active, index, steps.length, go, stop]);

  if (!active || !step || !me) return null;
  const last = index === steps.length - 1;
  // Offer each video once in a walkthrough, on the first card it belongs to.
  const filmOf = (s: TourStep) => (typeof s.watch === "function" ? s.watch(me) : s.watch);
  const film = steps.slice(0, index).some((s) => filmOf(s) === filmOf(step)) ? undefined : filmOf(step);
  const text = step.missing ? step.absent! : typeof step.body === "function" ? step.body(me) : step.body;

  return (
    <div className="fixed inset-0 z-[70]" role="dialog" aria-modal aria-label={`Help: ${TOURS[active].title}`}>
      {box ? (
        <div
          className="pointer-events-none absolute rounded-xl ring-2 ring-white transition-all duration-200 motion-reduce:transition-none"
          style={{ ...box, boxShadow: "0 0 0 9999px var(--dim)" }}
        />
      ) : (
        <div className="absolute inset-0 bg-shade/60" />
      )}
      <div
        ref={cardRef}
        tabIndex={-1}
        className="absolute flex max-h-[70vh] w-[min(25rem,calc(100vw-1.5rem))] flex-col rounded-2xl bg-white shadow-2xl outline-none"
        style={pos ?? { top: 0, left: 0, visibility: "hidden" }}
      >
        <div className="flex items-start justify-between gap-3 px-5 pt-4">
          <div>
            <p className="text-xs text-zinc-500">
              {TOURS[active].title} · {index + 1} of {steps.length}
            </p>
            <h2 className="mt-0.5 text-base font-semibold text-zinc-900">{step.title}</h2>
          </div>
          <IconButton icon="close" label="Close help" className="-mr-2 -mt-1 shrink-0" onClick={stop} />
        </div>
        <div className="space-y-2 overflow-y-auto px-5 py-2 text-sm leading-relaxed text-zinc-700">
          {step.missing && <p className="text-xs font-medium text-zinc-500">Not on your screen right now</p>}
          {text.split("\n").map((line, i) => {
            const m = /^([^.:“”]{2,28}): (.+)$/.exec(line);
            return (
              <p key={i}>
                {m ? (
                  <>
                    <span className="font-semibold text-zinc-900">{m[1]}:</span> {m[2]}
                  </>
                ) : (
                  line
                )}
              </p>
            );
          })}
          {film && (
            <Button
              size="sm"
              icon="smart_display"
              onClick={() => {
                stop();
                watchLesson(film);
              }}
            >
              Watch: {LESSONS[film].title}
            </Button>
          )}
          {step.example && !step.missing && (
            <p className="rounded-lg bg-zinc-100 px-3 py-2 text-[13px] text-zinc-700">
              <span className="font-semibold text-zinc-900">Example.</span> {step.example}
            </p>
          )}
        </div>
        <div className="flex items-center justify-between gap-2 px-5 pb-4 pt-2">
          <Link href="/dashboard/guide" onClick={stop} className="text-[13px] font-medium text-zinc-500 hover:text-zinc-900">
            Full guide
          </Link>
          <div className="flex gap-2">
            {index > 0 && (
              <Button size="sm" onClick={() => go(index - 1)}>
                Back
              </Button>
            )}
            <Button size="sm" variant="primary" onClick={() => (last ? stop() : go(index + 1))}>
              {last ? "Done" : "Next"}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
