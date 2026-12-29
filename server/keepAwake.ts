/** Render's free plan puts a site to sleep after 15 quiet minutes. */
const EVERY_MS = 10 * 60_000;

// On globalThis, because the pages and the start-up code are built apart and may not share this file's memory.
const seen = globalThis as { fourdxUsedAt?: number };
export const markUsed = () => void (seen.fourdxUsedAt = Date.now());
export const usedWithin = (ms: number) => Date.now() - (seen.fourdxUsedAt ?? 0) < ms;

/**
 * On Render's free plan, visits the site itself every 10 minutes, day and night, so it never sleeps and
 * reminders go out. A whole month is at most 744 hours, and Render gives a workspace 750 free. So 4DX must
 * be the only free web service running there: when the hours run out, Render stops the site until next month.
 * Set KEEP_AWAKE to "no" to stop it. A paid plan doesn't need it.
 */
export function startKeepingAwake() {
  const url = process.env.RENDER_EXTERNAL_URL;
  if (!url || process.env.KEEP_AWAKE === "no") return;
  setInterval(() => {
    fetch(`${url}/login`, { signal: AbortSignal.timeout(30_000) }).then((r) => r.arrayBuffer()).catch((error) => console.error("[awake]", error));
  }, EVERY_MS).unref?.();
}
