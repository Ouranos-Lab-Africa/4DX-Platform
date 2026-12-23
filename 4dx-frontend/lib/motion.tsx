"use client";

import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type RefObject } from "react";

/**
 * The small movements. Rules: each one tells the person something (where a thing came from,
 * that a press worked, how long to wait), it's over in about a third of a second, it never
 * holds anyone up, and it's off for people who asked their device for less motion.
 * The keyframes are at the end of globals.css.
 */
export const calm = () => typeof window === "undefined" || window.matchMedia("(prefers-reduced-motion: reduce)").matches;

const useBrowserLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

// ─── Things grow out of what was pressed ────────────────────────────────────

let pressed: { x: number; y: number; at: number } | null = null;
if (typeof window !== "undefined") {
  window.addEventListener("pointerdown", (e) => (pressed = { x: e.clientX, y: e.clientY, at: Date.now() }), true);
  // Opened with a key: whatever has focus is where it came from.
  window.addEventListener("keydown", () => (pressed = null), true);
}

/** Makes `ref` grow from the button that opened it. */
export function useGrowFrom(ref: RefObject<HTMLElement | null>, open: boolean, trigger?: RefObject<HTMLElement | null>) {
  useBrowserLayoutEffect(() => {
    const el = ref.current;
    if (!open || !el) return;
    // Measured at its full size, not at the start of growing.
    el.style.animation = "none";
    const box = el.getBoundingClientRect();
    el.style.animation = "";
    const from = trigger?.current?.getBoundingClientRect();
    const point = from ? { x: from.x + from.width / 2, y: from.y + from.height / 2 } : pressed && Date.now() - pressed.at < 1500 ? pressed : null;
    el.style.transformOrigin = point ? `${point.x - box.x}px ${point.y - box.y}px` : "50% 30%";
  }, [open, ref, trigger]);
}

// ─── The pill behind the chosen tab ─────────────────────────────────────────

/** Sits behind the child marked data-on, and glides to the next one: the front edge goes first. */
export function Glide({ on, className }: { on: string; className?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const was = useRef<{ x: number; y: number } | null>(null);
  useBrowserLayoutEffect(() => {
    const pill = ref.current;
    const row = pill?.parentElement;
    if (!pill || !row) return;
    const place = (moving: boolean) => {
      const tab = row.querySelector<HTMLElement>(":scope > [data-on]");
      pill.style.opacity = tab ? "1" : "0";
      if (!tab || !tab.offsetWidth) return;
      const to = { x: tab.offsetLeft, y: tab.offsetTop };
      const back = was.current && (to.x < was.current.x || to.y < was.current.y);
      const glide = moving && was.current && !calm();
      const [front, rear] = ["200ms cubic-bezier(.3,.9,.3,1)", "340ms cubic-bezier(.3,.9,.3,1)"];
      const [end, start] = back ? [rear, front] : [front, rear];
      pill.style.transition = glide ? `left ${start}, top ${start}, right ${end}, bottom ${end}` : "none";
      pill.style.left = `${to.x}px`;
      pill.style.top = `${to.y}px`;
      pill.style.right = `${row.scrollWidth - to.x - tab.offsetWidth}px`;
      pill.style.bottom = `${row.clientHeight - to.y - tab.offsetHeight}px`;
      was.current = to;
    };
    place(true);
    let first = true;
    const watch = new ResizeObserver(() => {
      if (first) first = false;
      else place(false);
    });
    watch.observe(row);
    for (const tab of row.children) if (tab !== pill) watch.observe(tab);
    return () => watch.disconnect();
  }, [on]);
  return <span ref={ref} aria-hidden className={`pointer-events-none absolute opacity-0 ${className ?? ""}`} />;
}

// ─── Buttons ────────────────────────────────────────────────────────────────

/** Leans a few pixels toward the mouse; the label leans a little more. Mouse only. */
export function useLean<T extends HTMLElement>(on: boolean | undefined) {
  if (!on) return {};
  return {
    "data-lean": true,
    onPointerMove: (e: React.PointerEvent<T>) => {
      if (e.pointerType !== "mouse" || calm()) return;
      const el = e.currentTarget;
      const box = el.getBoundingClientRect();
      el.style.setProperty("--lean-x", String(((e.clientX - box.x) / box.width - 0.5) * 2));
      el.style.setProperty("--lean-y", String(((e.clientY - box.y) / box.height - 0.5) * 2));
    },
    onPointerLeave: (e: React.PointerEvent<T>) => {
      e.currentTarget.style.setProperty("--lean-x", "0");
      e.currentTarget.style.setProperty("--lean-y", "0");
    },
  };
}

/** idle → bar (only if it takes a moment) → full → idle. */
export function useBusyBar(loading: boolean | undefined) {
  const [bar, setBar] = useState<"bar" | "full" | null>(null);
  useEffect(() => {
    if (loading) {
      const id = setTimeout(() => setBar("bar"), 180);
      return () => clearTimeout(id);
    }
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setBar((b) => (b ? "full" : null));
    const id = setTimeout(() => setBar(null), 200);
    return () => clearTimeout(id);
  }, [loading]);
  return bar;
}

const HOLD = 800;
/** Runs `done` once the button has been held long enough. Letting go early drains it. */
export function useHold(done: () => void) {
  const [held, setHeld] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const touched = useRef(false);
  useEffect(() => () => clearTimeout(timer.current), []);
  const start = () => {
    touched.current = true;
    if (timer.current) return;
    setHeld(true);
    timer.current = setTimeout(done, HOLD);
  };
  const stop = () => {
    clearTimeout(timer.current);
    timer.current = undefined;
    setHeld(false);
  };
  const isKey = (e: React.KeyboardEvent) => e.key === "Enter" || e.key === " ";
  return {
    held,
    fill: { transition: `transform ${held ? HOLD : 220}ms ${held ? "linear" : "ease-out"}`, transform: `scaleX(${held ? 1 : 0})` } as CSSProperties,
    props: {
      onPointerDown: (e: React.PointerEvent) => e.button === 0 && start(),
      onPointerUp: stop,
      onPointerLeave: stop,
      onPointerCancel: stop,
      onContextMenu: (e: React.MouseEvent) => e.preventDefault(),
      onBlur: stop,
      onKeyDown: (e: React.KeyboardEvent) => {
        if (!isKey(e)) return;
        e.preventDefault();
        if (!e.repeat) start();
      },
      onKeyUp: (e: React.KeyboardEvent) => isKey(e) && stop(),
      // Screen readers and switches can only "click": the question itself was their warning.
      onClick: () => {
        if (!touched.current) done();
        touched.current = false;
      },
    },
  };
}

// ─── Loading ────────────────────────────────────────────────────────────────

let leaving: HTMLElement | null = null;
const clearLeaving = () => {
  leaving?.remove();
  leaving = null;
};
const backdrop = (el: HTMLElement | null): string => {
  for (; el; el = el.parentElement) {
    const c = getComputedStyle(el).backgroundColor;
    if (c !== "rgba(0, 0, 0, 0)" && c !== "transparent") return c;
  }
  return "white";
};

/**
 * Grey shapes where the content will be. When it arrives, the shimmer sweeps across once more
 * and uncovers it: a copy of the shapes stays on top and is wiped away.
 */
export function Skeleton({ kind }: { kind: "page" | "rows" }) {
  const ref = useRef<HTMLDivElement>(null);
  useBrowserLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    clearLeaving();
    const since = Date.now();
    const bg = backdrop(el);
    const over = el.closest("[role=dialog],aside");
    return () => {
      const box = el.getBoundingClientRect();
      if (calm() || Date.now() - since < 260 || !box.width) return;
      const copy = el.cloneNode(true) as HTMLElement;
      copy.className = "skeleton-leaving";
      Object.assign(copy.style, { left: `${box.x}px`, top: `${box.y}px`, width: `${box.width}px`, height: `${box.height}px`, background: bg, zIndex: over ? "55" : "10" });
      document.body.append(copy);
      leaving = copy;
      copy.addEventListener("animationend", (e) => e.target === copy && copy.remove());
      setTimeout(() => copy.remove(), 700);
    };
  }, []);
  const bar = (w: string, h = "h-3.5") => <span className={`shimmer block rounded-md ${h}`} style={{ width: w }} />;
  const row = (w: string) => (
    <div key={w} className="flex items-center gap-3 px-4 py-3.5">
      <span className="shimmer h-5.5 w-5.5 shrink-0 rounded-full" />
      <div className="flex-1 space-y-2">
        {bar(w)}
        {bar("22%", "h-2.5")}
      </div>
    </div>
  );
  return (
    <div ref={ref} role="status" aria-label="Loading" className="skeleton">
      {kind === "page" ? (
        <div className="space-y-6 py-1">
          {bar("38%", "h-6")}
          <div className="grid gap-3 sm:grid-cols-2">
            {[0, 1].map((n) => (
              <div key={n} className="space-y-3 rounded-xl border border-zinc-200 bg-white p-4">
                {bar("55%")}
                {bar("100%", "h-2")}
              </div>
            ))}
          </div>
          <div className="rounded-xl border border-zinc-200 bg-white py-1">{["62%", "48%", "71%", "40%"].map(row)}</div>
        </div>
      ) : (
        <div className="py-1">{["62%", "48%", "71%"].map(row)}</div>
      )}
    </div>
  );
}

// ─── Finishing a task ───────────────────────────────────────────────────────

const POUR = 700;
/** How long a row still has to wait for its circle to fill. */
export const pourLeft = (since: number | null) => (since && !calm() ? Math.max(0, since + POUR - Date.now()) : 0);
/** The circle fills up like a glass, sloshes, and becomes a tick. */
export function PouredTick({ className = "h-5.5 w-5.5" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={`poured ${className}`} aria-hidden>
      <defs>
        <clipPath id="poured-glass">
          <circle cx="12" cy="12" r="10" />
        </clipPath>
      </defs>
      <circle cx="12" cy="12" r="9.2" className="fill-white stroke-emerald-600" strokeWidth="1.6" />
      <g clipPath="url(#poured-glass)">
        <g className="poured-rise">
          <path className="poured-wave fill-emerald-600" d="M-24 4 q6 -4 12 0 t12 0 t12 0 t12 0 t12 0 V40 H-24 Z" />
        </g>
      </g>
      <path className="poured-check" d="M7.4 12.4 l3.1 3.1 l6.1 -6.6" fill="none" stroke="white" strokeWidth="2" strokeLinecap="square" pathLength="1" />
    </svg>
  );
}

// ─── Messages you can throw away ────────────────────────────────────────────

/** Drag sideways to throw it away. It swings with how fast it's moved. */
export function useThrow(gone: () => void) {
  const ref = useRef<HTMLDivElement>(null);
  const drag = useRef<{ x: number; last: number; at: number; speed: number; tilt: number; moved: boolean } | null>(null);
  const put = (x: number, tilt: number, transition: string) => {
    if (!ref.current) return;
    ref.current.style.transition = transition;
    ref.current.style.transform = `translateX(${x}px) rotate(${tilt}deg)`;
    ref.current.style.opacity = String(Math.max(0, 1 - Math.abs(x) / 320));
  };
  const end = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    const x = e.clientX - d.x;
    if (d.moved && e.type !== "pointercancel" && (Math.abs(x) > 90 || Math.abs(d.speed) > 0.6)) {
      const way = Math.sign(Math.abs(x) > 90 ? x : d.speed);
      put(way * 420, calm() ? 0 : way * 14, "transform 200ms ease-out, opacity 200ms ease-out");
      setTimeout(gone, 190);
    } else put(0, 0, "transform 380ms cubic-bezier(.3,1.6,.5,1), opacity 200ms");
    setTimeout(() => (drag.current = null), 0);
  };
  return {
    ref,
    style: { touchAction: "pan-y" } as CSSProperties,
    onPointerDown: (e: React.PointerEvent) => {
      if ((e.target as HTMLElement).closest("button")) return;
      drag.current = { x: e.clientX, last: e.clientX, at: e.timeStamp, speed: 0, tilt: 0, moved: false };
      e.currentTarget.setPointerCapture(e.pointerId);
    },
    onPointerMove: (e: React.PointerEvent) => {
      const d = drag.current;
      if (!d) return;
      const ms = Math.max(1, e.timeStamp - d.at);
      d.speed = d.speed * 0.6 + ((e.clientX - d.last) / ms) * 0.4;
      d.last = e.clientX;
      d.at = e.timeStamp;
      const x = e.clientX - d.x;
      d.moved ||= Math.abs(x) > 5;
      if (!d.moved) return;
      d.tilt = d.tilt * 0.7 + Math.max(-12, Math.min(12, d.speed * 9)) * 0.3;
      put(x, calm() ? 0 : d.tilt, "none");
    },
    onPointerUp: end,
    onPointerCancel: end,
    /** A plain tap also closes it; the end of a drag isn't a tap. */
    onClick: () => !drag.current?.moved && gone(),
  };
}
