import { localParts, safeTimeZone } from "./time";

/** Render's free plan puts a site to sleep after 15 quiet minutes. */
const EVERY_MS = 10 * 60_000;
const FROM_HOUR = 6;
const UNTIL_HOUR = 22;

/** Every day, 6:00 to 22:00: about 500 of the 750 hours a month that Render gives free. */
export function isDaytime(now: Date, timeZone: string) {
  const { hour } = localParts(now, timeZone);
  return hour >= FROM_HOUR && hour < UNTIL_HOUR;
}

// On globalThis, because the pages and the start-up code are built apart and may not share this file's memory.
const seen = globalThis as { fourdxUsedAt?: number };
export const markUsed = () => void (seen.fourdxUsedAt = Date.now());
export const usedWithin = (ms: number) => Date.now() - (seen.fourdxUsedAt ?? 0) < ms;

/**
 * On Render's free plan, visits the site itself in the daytime, so it stays quick and reminders go out.
 * It can't wake a site that's asleep: .github/workflows/wake.yml does that each morning.
 * Set KEEP_AWAKE to "no" to stop it. A paid plan doesn't need it.
 */
export function startKeepingAwake() {
  const url = process.env.RENDER_EXTERNAL_URL;
  if (!url || process.env.KEEP_AWAKE === "no") return;
  const timeZone = safeTimeZone(process.env.COMPANY_TIMEZONE || "Africa/Lagos");
  setInterval(() => {
    if (!isDaytime(new Date(), timeZone)) return;
    fetch(`${url}/login`, { signal: AbortSignal.timeout(30_000) }).then((r) => r.arrayBuffer()).catch((error) => console.error("[awake]", error));
  }, EVERY_MS).unref?.();
}
