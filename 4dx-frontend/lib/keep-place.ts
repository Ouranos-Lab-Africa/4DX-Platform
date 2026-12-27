import { useEffect } from "react";

const KEY = "4dx.place";
const GIVE_UP_MS = 3000;

/**
 * After a refresh you're where you left off, not back at the top. The browser can't do this by
 * itself, because the page is still short when it tries: the tasks come in a moment later.
 * (Back and forward already work.)
 */
export function useKeepPlace() {
  useEffect(() => {
    const here = () => location.pathname + location.search;
    const keep = () => {
      try {
        sessionStorage.setItem(KEY, JSON.stringify({ at: here(), y: window.scrollY }));
      } catch {}
    };
    window.addEventListener("pagehide", keep);

    let frame = 0;
    const stop = () => cancelAnimationFrame(frame);
    try {
      const was = JSON.parse(sessionStorage.getItem(KEY) ?? "null") as { at: string; y: number } | null;
      sessionStorage.removeItem(KEY);
      const [visit] = performance.getEntriesByType("navigation") as PerformanceNavigationTiming[];
      if (was && was.y > 0 && was.at === here() && visit?.type === "reload") {
        const until = performance.now() + GIVE_UP_MS;
        let height = 0;
        const go = () => {
          const tall = document.documentElement.scrollHeight;
          // Again each time something arrives and changes the page's height, until it settles.
          if (tall !== height && tall - window.innerHeight >= was.y) window.scrollTo(0, was.y);
          height = tall;
          if (performance.now() < until) frame = requestAnimationFrame(go);
        };
        go();
        // Someone who starts scrolling by themselves is left alone.
        for (const e of ["wheel", "pointerdown", "touchstart", "keydown"]) window.addEventListener(e, stop, { once: true, passive: true });
      }
    } catch {}
    return () => {
      window.removeEventListener("pagehide", keep);
      stop();
      for (const e of ["wheel", "pointerdown", "touchstart", "keydown"]) window.removeEventListener(e, stop);
    };
  }, []);
}
