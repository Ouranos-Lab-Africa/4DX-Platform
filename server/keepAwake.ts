/** Render's free plan puts a site to sleep after 15 quiet minutes. */
const EVERY_MS = 10 * 60_000;

// On globalThis, because the pages and the start-up code are built apart and may not share this file's memory.
const seen = globalThis as { fourdxUsedAt?: number };
export const markUsed = () => void (seen.fourdxUsedAt = Date.now());
export const usedWithin = (ms: number) => Date.now() - (seen.fourdxUsedAt ?? 0) < ms;

/** Monday to Friday, from 6:00 (so it's surely up by 7:00) to 19:00 in Lagos, which is UTC+1 all year. */
export function isWorkTime(at: number) {
  const lagos = new Date(at + 60 * 60_000);
  const day = lagos.getUTCDay();
  const hour = lagos.getUTCHours();
  return day >= 1 && day <= 5 && hour >= 6 && hour < 19;
}

/**
 * On Render's free plan, visits the site itself every 10 minutes on work days, so it doesn't sleep and
 * reminders go out. Asleep, it can't wake itself: .github/workflows/wake.yml opens it each work morning.
 * Render gives a workspace 750 free hours a month for all its sites together, and stops them all when those
 * run out. This uses at most 299, so 4DX and Cradle fit side by side.
 * Set KEEP_AWAKE to "no" to stop it, or "always" for day and night (744 hours: only when 4DX is alone there).
 */
export function startKeepingAwake() {
  const url = process.env.RENDER_EXTERNAL_URL;
  const mode = process.env.KEEP_AWAKE;
  if (!url || mode === "no") return;
  setInterval(() => {
    if (mode !== "always" && !isWorkTime(Date.now())) return;
    fetch(`${url}/login`, { signal: AbortSignal.timeout(30_000) }).then((r) => r.arrayBuffer()).catch((error) => console.error("[awake]", error));
  }, EVERY_MS).unref?.();
}
