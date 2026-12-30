import crypto from "crypto";
import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { router, actorProcedure } from "../trpc";
import { requireAdmin } from "../access";
import { auditLog } from "../audit";
import { appUrl } from "../appUrl";
import { sendEmail } from "../email";
import { PROVIDERS } from "../mailbox";
import { seal, sha256 } from "../seal";
import { APP_EVENTS, checkAddress, post, type AppEvent } from "../tellApps";

const adminProcedure = actorProcedure.use(({ ctx, next }) => {
  requireAdmin(ctx.actor);
  return next();
});

const events = z.array(z.enum(Object.keys(APP_EVENTS) as [AppEvent, ...AppEvent[]])).min(1, "Pick at least one thing to tell it.");
const name = z.string().trim().min(2, "Give it a name.").max(60);

export const connectionsRouter = router({
  get: adminProcedure.query(async ({ ctx }) => {
    const { actor, db } = ctx;
    const [mailbox, keys, hooks] = await Promise.all([
      db.mailbox.findUnique({ where: { orgId: actor.orgId }, select: { kind: true, email: true, linkedAt: true, lastSentAt: true, problem: true } }),
      db.apiKey.findMany({ where: { orgId: actor.orgId, revokedAt: null }, orderBy: { createdAt: "asc" }, select: { id: true, name: true, hint: true, createdAt: true, lastUsedAt: true, user: { select: { name: true, deactivatedAt: true } } } }),
      db.webhook.findMany({ where: { orgId: actor.orgId }, orderBy: { createdAt: "asc" }, select: { id: true, name: true, url: true, events: true, active: true, lastAt: true, lastResult: true, _count: { select: { messages: { where: { doneAt: null, nextTryAt: { not: null } } } } } } }),
    ]);
    return {
      site: appUrl(),
      /** Whose settings are in place, so linking can start. */
      ready: { OUTLOOK: Boolean(PROVIDERS.OUTLOOK.app()), GMAIL: Boolean(PROVIDERS.GMAIL.app()) },
      otherEmail: Boolean(process.env.RESEND_API_KEY),
      mailbox,
      keys,
      hooks: hooks.map(({ _count, ...h }) => ({ ...h, waiting: _count.messages })),
    };
  }),

  unlinkMailbox: adminProcedure.mutation(async ({ ctx }) => {
    await ctx.db.mailbox.deleteMany({ where: { orgId: ctx.actor.orgId } });
    await auditLog({ db: ctx.db, actorUserId: ctx.actor.userId, entityType: "Mailbox", entityId: ctx.actor.orgId, action: "MAILBOX_UNLINKED" });
    return { ok: true };
  }),

  testEmail: adminProcedure.mutation(async ({ ctx }) => {
    const me = await ctx.db.user.findUniqueOrThrow({ where: { id: ctx.actor.userId }, select: { email: true } });
    const sent = await sendEmail({ to: me.email, subject: "4DX can send emails", html: `<p>It works. 4DX can now send emails.</p><p><a href="${appUrl()}/dashboard">Open 4DX</a></p>` });
    if (!sent) throw new TRPCError({ code: "BAD_REQUEST", message: "The email didn't go out. Try again, or link the mailbox again." });
    return { to: me.email };
  }),

  /** The key is in this answer and nowhere else afterwards. */
  addKey: adminProcedure.input(z.object({ name, userId: z.string() })).mutation(async ({ ctx, input }) => {
    const { actor, db } = ctx;
    const person = await db.orgMembership.findFirst({ where: { orgId: actor.orgId, userId: input.userId, role: { not: "ADMIN" }, user: { deactivatedAt: null } } });
    if (!person) throw new TRPCError({ code: "BAD_REQUEST", message: "Pick someone who can have tasks. An Admin can't." });
    const key = `4dx_${crypto.randomBytes(32).toString("base64url")}`;
    const made = await db.apiKey.create({ data: { orgId: actor.orgId, userId: input.userId, name: input.name, key: sha256(key), hint: key.slice(-4) } });
    await auditLog({ db, actorUserId: actor.userId, entityType: "ApiKey", entityId: made.id, action: "KEY_ADDED", after: { name: input.name, worksAs: input.userId } });
    return { key };
  }),

  removeKey: adminProcedure.input(z.object({ id: z.string() })).mutation(async ({ ctx, input }) => {
    const { count } = await ctx.db.apiKey.updateMany({ where: { id: input.id, orgId: ctx.actor.orgId, revokedAt: null }, data: { revokedAt: new Date() } });
    if (count) await auditLog({ db: ctx.db, actorUserId: ctx.actor.userId, entityType: "ApiKey", entityId: input.id, action: "KEY_REMOVED" });
    return { ok: true };
  }),

  /** Like a key, its secret is shown once. */
  addHook: adminProcedure.input(z.object({ name, url: z.string().trim().max(500), events })).mutation(async ({ ctx, input }) => {
    const { actor, db } = ctx;
    const problem = checkAddress(input.url);
    if (problem) throw new TRPCError({ code: "BAD_REQUEST", message: problem });
    if ((await db.webhook.count({ where: { orgId: actor.orgId } })) >= 20) throw new TRPCError({ code: "BAD_REQUEST", message: "That's 20 already. Remove one first." });
    const secret = `4dxs_${crypto.randomBytes(24).toString("base64url")}`;
    const made = await db.webhook.create({ data: { orgId: actor.orgId, name: input.name, url: input.url, events: input.events, secret: seal(secret) } });
    await auditLog({ db, actorUserId: actor.userId, entityType: "Webhook", entityId: made.id, action: "APP_ADDED", after: { name: input.name, host: new URL(input.url).host } });
    return { secret };
  }),

  setHook: adminProcedure.input(z.object({ id: z.string(), active: z.boolean() })).mutation(async ({ ctx, input }) => {
    await ctx.db.webhook.updateMany({ where: { id: input.id, orgId: ctx.actor.orgId }, data: { active: input.active } });
    return { ok: true };
  }),

  removeHook: adminProcedure.input(z.object({ id: z.string() })).mutation(async ({ ctx, input }) => {
    const { count } = await ctx.db.webhook.deleteMany({ where: { id: input.id, orgId: ctx.actor.orgId } });
    if (count) await auditLog({ db: ctx.db, actorUserId: ctx.actor.userId, entityType: "Webhook", entityId: input.id, action: "APP_REMOVED" });
    return { ok: true };
  }),

  testHook: adminProcedure.input(z.object({ id: z.string() })).mutation(async ({ ctx, input }) => {
    const hook = await ctx.db.webhook.findFirst({ where: { id: input.id, orgId: ctx.actor.orgId } });
    if (!hook) throw new TRPCError({ code: "NOT_FOUND", message: "That app was removed." });
    const problem = await post(hook, { id: crypto.randomUUID(), event: "test", createdAt: new Date(), body: { message: "Hello from 4DX" } });
    await ctx.db.webhook.update({ where: { id: hook.id }, data: { lastAt: new Date(), lastResult: problem } });
    if (problem) throw new TRPCError({ code: "BAD_REQUEST", message: problem });
    return { ok: true };
  }),
});
