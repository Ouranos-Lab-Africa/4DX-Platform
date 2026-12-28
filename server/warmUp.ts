import crypto from "node:crypto";
import { db } from "./db";
import { appRouter } from "./routers/_app";

/**
 * A server that has just started is slow the first time it does anything, and on the free plan's small
 * processor that made the first person wait over 10 seconds. So it goes through the usual pages itself first.
 * It only reads, and nothing it reads leaves the server.
 */
const shared = globalThis as { fourdxWarmKey?: string };

/** Asked for through the same address as people's own requests, because that's the code that has to be warm. */
export async function startWarmingUp() {
  const port = process.env.PORT;
  if (!port || process.env.NODE_ENV !== "production") return;
  shared.fourdxWarmKey = crypto.randomUUID();
  const started = Date.now();
  const visit = (path: string, headers = {}) => fetch(`http://127.0.0.1:${port}${path}`, { headers, signal: AbortSignal.timeout(60_000) }).then((r) => r.arrayBuffer());
  for (let i = 0; i < 40; i++) {
    try {
      await visit("/api/auth/session");
      break;
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 250));
    }
  }
  try {
    await visit("/api/trpc/warm-up", { "x-warm-up": shared.fourdxWarmKey });
    for (const page of ["/dashboard", "/dashboard/scoreboard", "/dashboard/team", "/dashboard/people", "/login"]) await visit(page);
    console.log(`[warm-up] Ready for people after ${Date.now() - started} ms.`);
  } catch (error) {
    console.error("[warm-up] stopped", error);
  } finally {
    shared.fourdxWarmKey = undefined;
  }
}

export const isWarmUp = (req: Request) => Boolean(shared.fourdxWarmKey) && req.headers.get("x-warm-up") === shared.fourdxWarmKey;

export async function warmUp() {
  const active = { deactivatedAt: null };
  const seat = await db.teamMembership.findFirst({ where: { role: "LEAD", user: active, team: { archivedAt: null } }, select: { teamId: true, userId: true } });
  const boss = await db.orgMembership.findFirst({ where: { role: { in: ["MD", "ADMIN"] }, user: active }, orderBy: { role: "desc" }, select: { userId: true } });
  for (const userId of [seat?.userId, boss?.userId]) {
    if (!userId) continue;
    const as = appRouter.createCaller({ db, req: { headers: new Headers() } as never, session: { user: { id: userId }, expires: "" } as never, asking: {} });
    // The first things a page asks for come first, in case someone is already waiting.
    const looks: (() => Promise<unknown>)[] = [() => as.auth.me(), () => as.home.get(), () => as.notifications.getUnreadCount(), () => as.notifications.recent(), () => as.meetings.banner(), () => as.scoreboard.org({ weeksAgo: 0 }), () => as.people.list(), () => as.search.all({ q: "te" }), () => as.tasks.list({ view: "mine", showDone: false }), () => as.tasks.linkableGoals({ assigneeId: userId }), () => as.tasks.linkableLeadMeasures({ assigneeId: userId })];
    if (seat && userId === seat.userId) looks.push(() => as.scoreboard.team({ teamId: seat.teamId, weeksAgo: 0 }), () => as.teams.get({ teamId: seat.teamId }), () => as.meetings.get({ teamId: seat.teamId }));
    for (const look of looks) await look().catch(() => {});
  }
}
