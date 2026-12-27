/**
 * The door for other apps: /api/v1. See docs/API.md.
 *
 * Every key works as one person, and every change goes through the same code as
 * that person's own clicks. So an app can never do more than they could, and all
 * the rules (who may give whom a task, what needs a yes) hold here too.
 */
import { z, ZodError } from "zod";
import { TRPCError } from "@trpc/server";
import { db } from "./db";
import { appUrl } from "./appUrl";
import { canViewTeam, loadActor } from "./access";
import { ALREADY_SAVED } from "./deviceChanges";
import { checkBooleanRateLimit } from "./rateLimit";
import { sha256 } from "./seal";
import { zonedTime } from "./time";
import { appRouter } from "./routers/_app";

class Refused extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

const PER_MINUTE = 120;

async function whoIs(req: Request) {
  const key = req.headers.get("authorization")?.match(/^Bearer\s+(\S+)$/i)?.[1] ?? req.headers.get("x-api-key");
  if (!key) throw new Refused(401, "Send your key like this: Authorization: Bearer 4dx_...");
  const found = await db.apiKey.findUnique({ where: { key: sha256(key) }, include: { user: { select: { id: true, name: true, email: true, deactivatedAt: true } } } });
  if (!found?.user || found.revokedAt || (found.expiresAt && found.expiresAt < new Date())) throw new Refused(401, "This key doesn't work. It may have been removed.");
  if (found.user.deactivatedAt) throw new Refused(403, `This key works as ${found.user.name}, whose account is switched off.`);
  if (!checkBooleanRateLimit({ key: `api:${found.id}`, limit: PER_MINUTE, windowMs: 60_000 })) throw new Refused(429, `That's more than ${PER_MINUTE} calls in a minute. Wait a little.`);
  if (!found.lastUsedAt || found.lastUsedAt < new Date(Date.now() - 60_000)) await db.apiKey.update({ where: { id: found.id }, data: { lastUsedAt: new Date() } });
  return { keyId: found.id, user: found.user };
}

type Caller = ReturnType<typeof appRouter.createCaller>;
type Listed = Awaited<ReturnType<Caller["tasks"]["list"]>>[number];

const taskOut = (t: Pick<Listed, "id" | "title" | "description" | "status" | "deadline" | "completedAt" | "countValue" | "outcome" | "assignee" | "createdBy" | "wig" | "leadMeasure">) => ({
  id: t.id,
  title: t.title,
  description: t.description,
  status: t.status,
  deadline: t.deadline,
  completedAt: t.completedAt,
  person: t.assignee,
  createdBy: t.createdBy,
  amount: t.countValue,
  result: t.outcome,
  goal: t.wig,
  weeklyTarget: t.leadMeasure,
  link: `${appUrl()}/dashboard?task=${t.id}`,
});

const when = z.union([z.iso.datetime({ offset: true }), z.iso.date()], "Write it like 2027-01-31T17:00:00+01:00, or 2027-01-31 for the end of that day's work.").nullish();
/** Just a day means five o'clock that day, where the company is. */
function deadlineOf(text: string | null | undefined, timeZone: string): Date | null | undefined {
  if (!text) return text === undefined ? undefined : null;
  if (text.includes("T")) return new Date(text);
  const [y, m, d] = text.split("-").map(Number);
  return zonedTime(y, m - 1, d, 17, 0, timeZone);
}
const newTask = z.strictObject({
  title: z.string(),
  description: z.string().nullish(),
  deadline: when,
  /** Email or id of whoever should do it. Left out: the person the key works as. */
  person: z.string().optional(),
  goalId: z.string().nullish(),
  weeklyTargetId: z.string().nullish(),
  amount: z.number().optional(),
});
/** Something a person has already done, as the CRM saw it. */
const work = z.strictObject({
  title: z.string().trim().min(1),
  person: z.string().optional(),
  goalId: z.string().optional(),
  weeklyTargetId: z.string().optional(),
  amount: z.number().positive().default(1),
  /** The day it happened. Left out: now. */
  day: z.iso.date("Write the day like 2027-01-31.").optional(),
});
const editTask = newTask.omit({ person: true }).partial();
const progress = z.strictObject({ add: z.number().optional(), set: z.number().optional(), note: z.string().max(500).optional() }).refine((p) => (p.add === undefined) !== (p.set === undefined), "Send either add or set, not both.");
const status = z.strictObject({ status: z.enum(["TODO", "IN_PROGRESS", "BLOCKED", "DONE"]), happened: z.boolean().optional(), note: z.string().max(1000).optional(), amount: z.number().positive().optional() });

async function findPerson(orgId: string, who: string) {
  const found = await db.orgMembership.findFirst({ where: { orgId, user: { deactivatedAt: null, OR: [{ id: who }, { email: who.trim().toLowerCase() }] } }, select: { userId: true } });
  if (!found) throw new Refused(404, `Nobody here has the email or id "${who}".`);
  return found.userId;
}

async function body(req: Request) {
  const text = await req.text();
  if (text.length > 100_000) throw new Refused(413, "That's too much at once.");
  try {
    return JSON.parse(text);
  } catch {
    throw new Refused(400, "The body must be JSON.");
  }
}

async function answer(req: Request, path: string[]): Promise<{ status?: number; data: unknown }> {
  const { keyId, user } = await whoIs(req);
  const headers = new Headers();
  const once = req.headers.get("idempotency-key");
  // The same words from the same key always give the same id, so a repeat is noticed.
  if (once) headers.set("x-change-id", sha256(`${keyId}:${path.join("/")}:${once}`));
  const act = appRouter.createCaller({ db, req: { headers } as never, session: { user, expires: "" } as never });
  const actor = await loadActor(db, user.id);
  const query = new URL(req.url).searchParams;
  const [what, id, more] = path;
  const route = `${req.method} ${[what, id && ":id", more].filter(Boolean).join("/")}`;

  const goals = async () => {
    const all = await db.wIG.findMany({
      where: { orgId: actor.orgId, status: "ACTIVE", OR: [{ teamId: null }, { team: { archivedAt: null } }] },
      orderBy: { createdAt: "asc" },
      include: { team: { select: { id: true, name: true } }, leadMeasures: { where: { archivedAt: null }, orderBy: { createdAt: "asc" }, select: { id: true, name: true, unit: true, target: true, targetType: true } } },
    });
    return all.filter((g) => !g.teamId || canViewTeam(actor, g.teamId));
  };
  const goalOut = ({ id, title, unit, fromValue, currentValue, toValue, deadline, team, source, leadMeasures }: Awaited<ReturnType<typeof goals>>[number]) => ({
    id, title, unit, from: fromValue, now: currentValue, target: toValue, deadline, team, movedBy: source, weeklyTargets: leadMeasures,
  });

  switch (route) {
    case "GET me":
      return { data: { id: user.id, name: user.name, email: user.email, role: actor.orgRole, teams: actor.teams } };

    case "GET people": {
      const { people } = await act.people.list();
      return { data: people.map(({ id, name, email, orgRole, teams, assign }) => ({ id, name, email, role: orgRole, teams, canGetTasks: assign !== null, needsApproval: assign === "APPROVAL" })) };
    }

    case "GET teams": {
      const teams = await db.team.findMany({ where: { orgId: actor.orgId, archivedAt: null }, orderBy: { name: "asc" }, select: { id: true, name: true, description: true } });
      return { data: teams.filter((t) => canViewTeam(actor, t.id)) };
    }

    case "GET goals":
      return { data: (await goals()).map(goalOut) };

    case "POST goals/:id/progress": {
      const p = progress.parse(await body(req));
      const goal = (await goals()).find((g) => g.id === id);
      if (!goal) throw new Refused(404, "No open goal with that id.");
      if (p.add !== undefined && goal.source === "TASKS") {
        // Written down as a finished piece of work, so people can see where the number came from.
        const t = await act.tasks.quickLog({ wigId: goal.id, amount: p.add, note: p.note });
        return { status: 201, data: { goal: goalOut((await goals()).find((g) => g.id === id)!), task: t.id, needsCheck: t.outcome === "CLAIMED" } };
      }
      if (p.add !== undefined && goal.source === "TEAM_GOALS") throw new Refused(400, "This goal adds up its teams' goals. Move the team's goal instead.");
      await act.goals.updateWigValue({ id: goal.id, currentValue: p.set ?? Math.round((goal.currentValue + p.add!) * 1e6) / 1e6 });
      return { data: { goal: goalOut((await goals()).find((g) => g.id === id)!), needsCheck: false } };
    }

    case "POST work": {
      const w = work.parse(await body(req));
      const day = deadlineOf(w.day, actor.timeZone);
      // Written as five o'clock, so today can still be ahead. Tomorrow can't.
      if (day && day.getTime() - Date.now() > 17 * 3600_000) throw new Refused(400, "That day hasn't come yet.");
      const t = await act.tasks.quickLog({
        note: w.title,
        personId: w.person ? await findPerson(actor.orgId, w.person) : undefined,
        wigId: w.goalId,
        leadMeasureId: w.weeklyTargetId,
        amount: w.amount,
        doneAt: day ? new Date(Math.min(day.getTime(), Date.now())) : undefined,
      });
      return { status: 201, data: { task: t.id, needsCheck: t.outcome === "CLAIMED" } };
    }

    case "GET tasks": {
      const person = query.get("person");
      const list = await act.tasks.list({ view: person ? "person" : "all", personId: person ? await findPerson(actor.orgId, person) : undefined, showDone: query.get("done") === "true" });
      return { data: list.map(taskOut) };
    }

    case "POST tasks": {
      const t = newTask.parse(await body(req));
      const made = await act.tasks.create({
        title: t.title,
        description: t.description,
        deadline: deadlineOf(t.deadline, actor.timeZone),
        wigId: t.goalId,
        leadMeasureId: t.weeklyTargetId,
        countValue: t.amount,
        assigneeId: t.person ? await findPerson(actor.orgId, t.person) : undefined,
      });
      return { status: 201, data: taskOut(made) };
    }

    case "GET tasks/:id":
      return { data: taskOut(await act.tasks.get({ id })) };

    case "PATCH tasks/:id": {
      const t = editTask.parse(await body(req));
      await act.tasks.update({ id, title: t.title, description: t.description, deadline: deadlineOf(t.deadline, actor.timeZone), wigId: t.goalId, leadMeasureId: t.weeklyTargetId, countValue: t.amount });
      return { data: taskOut(await act.tasks.get({ id })) };
    }

    case "POST tasks/:id/status": {
      const s = status.parse(await body(req));
      await act.tasks.setStatus({ id, status: s.status, result: s.status === "DONE" && (s.happened !== undefined || s.note || s.amount) ? { won: s.happened ?? true, note: s.note, amount: s.amount } : undefined });
      return { data: taskOut(await act.tasks.get({ id })) };
    }

    case "POST tasks/:id/comments": {
      const c = z.strictObject({ text: z.string() }).parse(await body(req));
      const made = await act.tasks.comment({ id, body: c.text });
      return { status: 201, data: { id: made.id } };
    }
  }
  throw new Refused(404, "There's nothing at this address. See the list in docs/API.md.");
}

const STATUS: Record<string, number> = { BAD_REQUEST: 400, UNAUTHORIZED: 401, FORBIDDEN: 403, NOT_FOUND: 404, CONFLICT: 409, TOO_MANY_REQUESTS: 429, TIMEOUT: 503 };

const words = (error: ZodError) => error.issues.map((i) => `${i.path.length ? `${i.path.join(".")}: ` : ""}${i.message}`).join(" ");

export async function handleApi(req: Request, path: string[]): Promise<Response> {
  const reply = (status: number, body: unknown) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
  try {
    const { status = 200, data } = await answer(req, path);
    return reply(status, { data });
  } catch (error) {
    if (error instanceof Refused) return reply(error.status, { error: error.message });
    if (error instanceof ZodError) return reply(400, { error: words(error) });
    if (error instanceof TRPCError) {
      if (error.message === ALREADY_SAVED) return reply(200, { data: null, alreadyDone: true });
      if (error.cause instanceof ZodError) return reply(400, { error: words(error.cause) });
      if (error.code in STATUS) return reply(STATUS[error.code], { error: error.message || error.code });
    }
    console.error("[api]", error);
    return reply(500, { error: "Something went wrong on our side. Try again." });
  }
}
