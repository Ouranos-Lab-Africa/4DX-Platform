/**
 * Telling other apps (a CRM, a spreadsheet, Zapier) that something happened here.
 * Messages are written down together with the change itself, then sent; if the
 * other app is down they are tried again for about a day and a half.
 */
import crypto from "crypto";
import http from "http";
import https from "https";
import dns from "dns";
import net from "net";
import type { Prisma } from "@/generated/prisma/client";
import { db } from "./db";
import { appUrl } from "./appUrl";
import { unseal } from "./seal";

export const APP_EVENTS = {
  "task.created": "A task is made",
  "task.done": "A task is finished",
  "task.stuck": "Someone is stuck",
  "goal.moved": "A goal's number changes",
  "goal.closed": "A goal is closed",
} as const;
export type AppEvent = keyof typeof APP_EVENTS;

const MINUTE = 60_000;
/** How long to wait after each failed try. After the last one we stop. */
const WAITS = [1, 5, 30, 120, 720, 1440].map((m) => m * MINUTE);
const KEEP_DAYS = 14;

type Writer = Pick<Prisma.TransactionClient, "webhook" | "webhookMessage">;

/** Never throws: an app that can't be told must not fail the change itself. Inside a transaction, pass the transaction. */
async function write(tx: Writer, orgId: string, event: AppEvent, data: () => Promise<Prisma.InputJsonObject | null>) {
  const hooks = await tx.webhook.findMany({ where: { orgId, active: true, events: { has: event } }, select: { id: true } });
  if (hooks.length === 0) return;
  const body = await data();
  if (!body) return;
  await tx.webhookMessage.createMany({ data: hooks.map((h) => ({ webhookId: h.id, event, body })) });
  sendSoon();
}

type Reader = Writer & Pick<Prisma.TransactionClient, "task" | "wIG">;
const who = { select: { name: true, email: true } } as const;

export async function tellAboutTask(tx: Reader, orgId: string, event: "task.created" | "task.done" | "task.stuck", taskId: string) {
  try {
    await write(tx, orgId, event, async () => {
      const t = await tx.task.findUnique({ where: { id: taskId }, include: { assignee: who, createdBy: who, wig: { select: { id: true, title: true, unit: true } } } });
      return t && {
        task: {
          id: t.id,
          title: t.title,
          description: t.description,
          status: t.status,
          deadline: t.deadline?.toISOString() ?? null,
          completedAt: t.completedAt?.toISOString() ?? null,
          person: t.assignee,
          createdBy: t.createdBy,
          amount: t.countValue,
          result: t.outcome,
          goal: t.wig,
          link: `${appUrl()}/dashboard?task=${t.id}`,
        },
      };
    });
  } catch (error) {
    console.error("[apps] failed to note a task", error);
  }
}

/** Runs inside the change's own transaction, so an error here has to be let through. */
export async function tellAboutGoal(tx: Reader, event: "goal.moved" | "goal.closed", wigId: string, change?: number) {
  const g = await tx.wIG.findUniqueOrThrow({ where: { id: wigId }, include: { team: { select: { id: true, name: true } } } });
  await write(tx, g.orgId, event, async () => ({
    goal: { id: g.id, title: g.title, unit: g.unit, from: g.fromValue, now: g.currentValue, target: g.toValue, status: g.status, deadline: g.deadline.toISOString(), team: g.team, link: `${appUrl()}/dashboard/scoreboard` },
    ...(change === undefined ? {} : { change }),
  }));
}

// ─── Sending ────────────────────────────────────────────────────────────────

const localAllowed = () => process.env.ALLOW_LOCAL_APPS === "yes";

// Two lists, because one list reads every IPv4 address as an IPv6 one too.
const blocked4 = new net.BlockList();
const blocked6 = new net.BlockList();
for (const [ip, bits] of [["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8], ["169.254.0.0", 16], ["172.16.0.0", 12], ["192.0.0.0", 24], ["192.168.0.0", 16], ["198.18.0.0", 15], ["224.0.0.0", 3]] as const) blocked4.addSubnet(ip, bits, "ipv4");
// Only 2000::/3 is the public internet; the rest is local, or an old way of writing an IPv4 address.
for (const [ip, bits] of [["::", 3], ["4000::", 2], ["8000::", 1], ["2002::", 16], ["2001::", 32]] as const) blocked6.addSubnet(ip, bits, "ipv6");

/** Addresses inside the building, or inside the hosting company: nobody outside should reach those through us. */
export const isPrivate = (ip: string) => (net.isIPv6(ip) ? blocked6.check(ip, "ipv6") : blocked4.check(ip, "ipv4"));

export function checkAddress(address: string): string | null {
  let url: URL;
  try {
    url = new URL(address);
  } catch {
    return "That isn't a web address.";
  }
  if (localAllowed()) return null;
  if (url.protocol !== "https:") return "The address must start with https://";
  if (url.username || url.password) return "Leave names and passwords out of the address.";
  const host = url.hostname.replace(/^\[|\]$/g, "");
  if (net.isIP(host) ? isPrivate(host) : !host.includes(".") || /\.(local|internal|localhost)$/i.test(host)) return "That address isn't on the internet.";
  return null;
}

/** The address is checked again at the moment of connecting, since a name can point somewhere else by then. */
const publicLookup: net.LookupFunction = (host, options, done) =>
  dns.lookup(host, { ...options, all: true }, (error, found) => {
    if (error) return done(error, "", 0);
    const ok = localAllowed() ? found : found.filter((a) => !isPrivate(a.address));
    if (ok.length === 0) return done(new Error("not on the internet"), "", 0);
    if (options.all) done(null, ok as never, 0);
    else done(null, ok[0].address, ok[0].family);
  });

export const sign = (secret: string, time: number, body: string) => `t=${time},v1=${crypto.createHmac("sha256", secret).update(`${time}.${body}`).digest("hex")}`;

/** Returns null when it arrived, otherwise what went wrong, in words for the Admin. */
export async function post(hook: { url: string; secret: string }, message: { id: string; event: string; createdAt: Date; body: unknown }): Promise<string | null> {
  const problem = checkAddress(hook.url);
  if (problem) return problem;
  const secret = unseal(hook.secret);
  if (!secret) return "Its secret can't be read any more. Remove it and add it again.";
  const body = JSON.stringify({ id: message.id, event: message.event, at: message.createdAt.toISOString(), ...(message.body as object) });
  const url = new URL(hook.url);
  return new Promise((resolve) => {
    const req = (url.protocol === "https:" ? https : http).request(url, {
      method: "POST",
      lookup: publicLookup,
      signal: AbortSignal.timeout(10_000),
      headers: { "Content-Type": "application/json", "Content-Length": Buffer.byteLength(body), "User-Agent": "4DX", "X-4DX-Event": message.event, "X-4DX-Id": message.id, "X-4DX-Signature": sign(secret, Math.floor(Date.now() / 1000), body) },
    });
    req.on("response", (res) => {
      const code = res.statusCode ?? 0;
      res.on("error", () => {});
      res.destroy();
      resolve(code >= 200 && code < 300 ? null : `The other app answered with error ${code}.`);
    });
    req.on("error", (error) => resolve(error.name === "AbortError" || error.name === "TimeoutError" ? "The other app took too long to answer." : "Couldn't reach the other app."));
    req.end(body);
  });
}

async function sendOne(id: string, nextTryAt: Date) {
  // Taken by moving its time on, so two copies of the app never send the same one together.
  const { count } = await db.webhookMessage.updateMany({ where: { id, nextTryAt, doneAt: null }, data: { nextTryAt: new Date(Date.now() + 5 * MINUTE), tries: { increment: 1 } } });
  if (count === 0) return;
  const m = await db.webhookMessage.findUnique({ where: { id }, include: { webhook: true } });
  if (!m) return;
  const problem = m.webhook.active ? await post(m.webhook, m) : "Switched off.";
  const wait = WAITS[m.tries - 1];
  await db.webhookMessage.updateMany({ where: { id }, data: problem ? { nextTryAt: wait && m.webhook.active ? new Date(Date.now() + wait) : null } : { doneAt: new Date(), nextTryAt: null } });
  if (m.webhook.active) await db.webhook.updateMany({ where: { id: m.webhookId }, data: { lastAt: new Date(), lastResult: problem } });
}

export async function sendDueMessages() {
  const due = await db.webhookMessage.findMany({ where: { doneAt: null, nextTryAt: { lte: new Date() } }, orderBy: { createdAt: "asc" }, take: 100, select: { id: true, nextTryAt: true } });
  for (let i = 0; i < due.length; i += 5) await Promise.all(due.slice(i, i + 5).map((m) => sendOne(m.id, m.nextTryAt!)));
  await db.webhookMessage.deleteMany({ where: { createdAt: { lt: new Date(Date.now() - KEEP_DAYS * 86400000) } } });
  return due.length;
}

/** When the next message has to be sent, or sent again. */
export async function nextMessageAt() {
  const next = await db.webhookMessage.findFirst({ where: { doneAt: null, nextTryAt: { not: null } }, orderBy: { nextTryAt: "asc" }, select: { nextTryAt: true } });
  return next?.nextTryAt?.getTime() ?? Infinity;
}

let soon: ReturnType<typeof setTimeout> | null = null;
/** A moment later, so the change has been saved by then. Anything missed goes with the next five-minute round. */
function sendSoon() {
  if (soon) return;
  soon = setTimeout(() => {
    soon = null;
    sendDueMessages().catch((error) => console.error("[apps] sending failed", error));
  }, 1000);
  soon.unref?.();
}
