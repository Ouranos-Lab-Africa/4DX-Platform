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

/** Popups on their way out, by name, so one that takes another's place doesn't close and open again. */
const closing = new Map<string, { at: number; stop: () => void }>();
const FAR = 0.12;

/**
 * Put inside a popup: it grows out of the button that opened it, and shrinks back into it when
 * it closes. By then React has taken the popup away, so what shrinks is a lifeless copy.
 */
export function Grow({ trigger, name, slide }: { trigger?: RefObject<HTMLElement | null>; name?: string; /** Comes in from the right edge instead. */ slide?: boolean }) {
  const mark = useRef<HTMLSpanElement>(null);
  useBrowserLayoutEffect(() => {
    const el = mark.current?.parentElement;
    if (!el) return;
    const behind = el.parentElement && getComputedStyle(el.parentElement).position === "fixed" ? el.parentElement : null;
    let box = el.getBoundingClientRect();
    if (trigger?.current) {
      // Never off the edge of the screen, or under the bar at the bottom of a phone.
      const wide = document.documentElement.clientWidth;
      const button = trigger.current.getBoundingClientRect();
      if (box.left < 8) el.style.marginRight = `${box.left - 8}px`;
      else if (box.right > wide - 8) el.style.marginLeft = `${wide - 8 - box.right}px`;
      if (box.bottom > window.innerHeight - (wide < 768 ? 76 : 8) && button.top > box.height + 64) Object.assign(el.style, { top: "auto", bottom: "100%", marginTop: "0", marginBottom: "4px" });
      box = el.getBoundingClientRect();
    }
    const focus = document.activeElement !== document.body && !el.contains(document.activeElement) ? document.activeElement : null;
    const from = (trigger?.current ?? (pressed ? null : focus))?.getBoundingClientRect();
    const point = from ? { x: from.x + from.width / 2, y: from.y + from.height / 2 } : pressed && Date.now() - pressed.at < 2500 ? pressed : null;
    const origin = point ? `${point.x - box.x}px ${point.y - box.y}px` : "50% 30%";
    const small = slide ? { transform: "translateX(100%)" } : { transform: `scale(${FAR})`, opacity: 0 };
    const before = name ? closing.get(name) : undefined;
    before?.stop();
    if (!calm() && !(before && Date.now() - before.at < 80)) {
      el.style.transformOrigin = origin;
      el.animate([small, slide ? { transform: "none" } : { transform: "none", opacity: 1 }], { duration: slide ? 240 : 260, easing: "cubic-bezier(.2,.9,.25,1)" });
      if (!slide) el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 110 });
      behind?.animate([{ backgroundColor: "transparent" }, {}], { duration: 200 });
    }
    return () => {
      const now = el.getBoundingClientRect();
      if (calm() || !now.width) return;
      const copy = el.cloneNode(true) as HTMLElement;
      // A copy only looks: no names, no roles, nothing to press or find.
      const was = [el, ...el.querySelectorAll<HTMLElement>("*")];
      [copy, ...copy.querySelectorAll<HTMLElement>("*")].forEach((c, n) => {
        for (const a of ["id", "role", "aria-label", "data-tour", "data-press", "name"]) c.removeAttribute(a);
        const w = was[n];
        if (w instanceof HTMLInputElement || w instanceof HTMLTextAreaElement || w instanceof HTMLSelectElement) (c as HTMLInputElement).value = w.value;
      });
      copy.inert = true;
      copy.setAttribute("aria-hidden", "true");
      copy.dataset.closing = "";
      const z = getComputedStyle(behind ?? el).zIndex;
      Object.assign(copy.style, { position: "fixed", inset: "auto", left: `${now.x}px`, top: `${now.y}px`, width: `${now.width}px`, height: `${now.height}px`, maxWidth: "none", maxHeight: "none", margin: "0", zIndex: z === "auto" ? "40" : z, transformOrigin: origin, pointerEvents: "none" });
      const parts: HTMLElement[] = [copy];
      if (behind) {
        const shade = document.createElement("div");
        shade.dataset.closing = "";
        Object.assign(shade.style, { position: "fixed", inset: "0", zIndex: z, background: getComputedStyle(behind).backgroundColor, pointerEvents: "none" });
        document.body.append(shade);
        shade.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 190, fill: "forwards" });
        parts.push(shade);
      }
      document.body.append(copy);
      was.forEach((w, n) => w.scrollTop && ([copy, ...copy.querySelectorAll<HTMLElement>("*")][n].scrollTop = w.scrollTop));
      copy.animate([{ transform: "none", opacity: 1 }, ...(slide ? [] : [{ opacity: 1, offset: 0.55 }]), small], { duration: 200, easing: "cubic-bezier(.5,0,.8,.4)", fill: "forwards" });
      const stop = () => parts.forEach((p) => p.remove());
      if (name) closing.set(name, { at: Date.now(), stop });
      setTimeout(stop, 200);
    };
    // Only as it opens and closes.
  }, []);
  return <span ref={mark} hidden />;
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
      const at = { left: `${to.x}px`, top: `${to.y}px`, right: `${row.clientWidth - to.x - tab.offsetWidth}px`, bottom: `${row.clientHeight - to.y - tab.offsetHeight}px` };
      // Nothing changed: leave it alone, it may still be gliding there.
      if (was.current && at.left === pill.style.left && at.top === pill.style.top && at.right === pill.style.right && at.bottom === pill.style.bottom) return;
      const back = was.current && (to.x < was.current.x || to.y < was.current.y);
      const glide = moving && was.current && !calm();
      const [front, rear] = ["200ms cubic-bezier(.3,.9,.3,1)", "340ms cubic-bezier(.3,.9,.3,1)"];
      const [end, start] = back ? [rear, front] : [front, rear];
      pill.style.transition = glide ? `left ${start}, top ${start}, right ${end}, bottom ${end}` : "none";
      Object.assign(pill.style, at);
      was.current = to;
    };
    place(true);
    // Tabs grow after the first look, when a number arrives or the font loads.
    const watch = new ResizeObserver(() => place(false));
    watch.observe(row);
    const look = () => {
      for (const tab of row.children) if (tab !== pill) watch.observe(tab);
      place(false);
    };
    look();
    // Tabs can come and go too.
    const changes = new MutationObserver(look);
    changes.observe(row, { childList: true });
    return () => {
      watch.disconnect();
      changes.disconnect();
    };
  }, [on]);
  return <span ref={ref} aria-hidden className={`pointer-events-none absolute m-0! opacity-0 ${className ?? ""}`} />;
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
  return "var(--color-white)";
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
