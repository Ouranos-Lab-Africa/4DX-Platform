"use client";

import { useEffect, useRef, type RefObject } from "react";
import { usePathname, useRouter } from "next/navigation";
import { calm } from "./motion";

/** Moving a finger across these does something of its own already. */
function busy(target: EventTarget | null, edge: Element) {
  for (let el = target instanceof Element ? target : null; el && el !== edge; el = el.parentElement) {
    if (el.matches("input, textarea, select, video, [role=dialog], [role=slider], [data-noswipe]")) return true;
    if (el.scrollWidth > el.clientWidth + 1 && /auto|scroll/.test(getComputedStyle(el).overflowX)) return true;
  }
  return false;
}

/** A quick swipe left or right goes to the page next door, in the order of the bar. */
export function useSwipePages(area: RefObject<HTMLElement | null>, tabs: { href: string; active: boolean }[]) {
  const router = useRouter();
  const pathname = usePathname();
  const now = useRef(tabs);
  useEffect(() => void (now.current = tabs));
  const from = useRef(0);
  useEffect(() => {
    const el = area.current;
    if (!el) return;
    let start: { x: number; y: number; at: number } | null = null;
    const down = (e: TouchEvent) => {
      const t = e.touches[0];
      // The very edges belong to the phone's own "back".
      start = e.touches.length === 1 && window.innerWidth < 768 && t.clientX > 28 && t.clientX < window.innerWidth - 28 && !busy(e.target, el) ? { x: t.clientX, y: t.clientY, at: Date.now() } : null;
    };
    const up = (e: TouchEvent) => {
      if (!start || e.touches.length) return void (start = null);
      const t = e.changedTouches[0];
      const [x, y, quick] = [t.clientX - start.x, t.clientY - start.y, Date.now() - start.at < 600];
      start = null;
      if (!quick || Math.abs(x) < 70 || Math.abs(x) < 2.5 * Math.abs(y) || window.getSelection()?.toString()) return;
      const at = now.current.findIndex((n) => n.active);
      const next = at < 0 ? undefined : now.current[at + (x < 0 ? 1 : -1)];
      if (!next) return;
      from.current = x < 0 ? 1 : -1;
      router.push(next.href);
    };
    const drop = () => void (start = null);
    el.addEventListener("touchstart", down, { passive: true });
    el.addEventListener("touchend", up, { passive: true });
    el.addEventListener("touchcancel", drop, { passive: true });
    return () => {
      el.removeEventListener("touchstart", down);
      el.removeEventListener("touchend", up);
      el.removeEventListener("touchcancel", drop);
    };
    // Nothing to listen on until it's known who is signed in.
  }, [area, router, tabs.length]);
  // The new page comes in from the side it was on.
  useEffect(() => {
    const side = from.current;
    from.current = 0;
    if (side && !calm()) area.current?.animate([{ transform: `translateX(${side * 36}px)`, opacity: 0.2 }, { transform: "none", opacity: 1 }], { duration: 220, easing: "cubic-bezier(.2,.9,.25,1)" });
  }, [pathname, area]);
}

/** Swipe a panel that came in from the right back out again, from anywhere on it. It follows the finger. */
export function useSwipeAway(panel: RefObject<HTMLElement | null>, open: boolean, onClose: () => void) {
  const close = useRef(onClose);
  useEffect(() => void (close.current = onClose));
  useEffect(() => {
    const el = panel.current;
    if (!open || !el) return;
    let start: { x: number; y: number; at: number } | null = null;
    let moving = false;
    const put = (x: number, how = "") => Object.assign(el.style, { transition: how, transform: x ? `translateX(${x}px)` : "" });
    const down = (e: TouchEvent) => {
      const t = e.touches[0];
      moving = false;
      start = e.touches.length === 1 && t.clientX > 24 && !busy(e.target, el) ? { x: t.clientX, y: t.clientY, at: Date.now() } : null;
    };
    const move = (e: TouchEvent) => {
      if (!start) return;
      const [x, y] = [e.touches[0].clientX - start.x, e.touches[0].clientY - start.y];
      if (!moving) {
        if (Math.hypot(x, y) < 12) return;
        if (x < 1.5 * Math.abs(y)) return void (start = null); // scrolling, or the other way
        moving = true;
      }
      if (!calm()) put(Math.max(0, x));
    };
    const up = (e: TouchEvent) => {
      if (!start || !moving) return void (start = null);
      const x = e.changedTouches[0].clientX - start.x;
      const fast = x / Math.max(1, Date.now() - start.at) > 0.5 && x > 40;
      start = null;
      if (x > 120 || fast) close.current();
      else put(0, "transform 180ms ease-out");
    };
    const drop = () => {
      if (moving) put(0, "transform 180ms ease-out");
      start = null;
    };
    el.addEventListener("touchstart", down, { passive: true });
    el.addEventListener("touchmove", move, { passive: true });
    el.addEventListener("touchend", up, { passive: true });
    el.addEventListener("touchcancel", drop, { passive: true });
    return () => {
      el.removeEventListener("touchstart", down);
      el.removeEventListener("touchmove", move);
      el.removeEventListener("touchend", up);
      el.removeEventListener("touchcancel", drop);
    };
  }, [panel, open]);
}
