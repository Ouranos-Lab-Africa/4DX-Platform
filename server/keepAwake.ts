import { localParts, safeTimeZone } from "./time";

/** Render's free plan puts a site to sleep after 15 quiet minutes. */
const EVERY_MS = 10 * 60_000;
const FROM_HOUR = 6;
const UNTIL_HOUR = 19;

export function isWorkTime(now: Date, timeZone: string) {
  const { weekday, hour } = localParts(now, timeZone);
  return weekday >= 1 && weekday <= 5 && hour >= FROM_HOUR && hour < UNTIL_HOUR;
}

/**
 * On Render's free plan, visits the site itself during work hours, so it stays quick and reminders go out.
 * It can't wake a site that's asleep: .github/workflows/wake.yml does that each morning.
 * Set KEEP_AWAKE to "no" to stop it. A paid plan doesn't need it.
 */
export function startKeepingAwake() {
  const url = process.env.RENDER_EXTERNAL_URL;
  if (!url || process.env.KEEP_AWAKE === "no") return;
  const timeZone = safeTimeZone(process.env.COMPANY_TIMEZONE || "Africa/Lagos");
  setInterval(() => {
    if (!isWorkTime(new Date(), timeZone)) return;
    fetch(`${url}/login`, { signal: AbortSignal.timeout(30_000) }).then((r) => r.arrayBuffer()).catch((error) => console.error("[awake]", error));
  }, EVERY_MS).unref?.();
}
