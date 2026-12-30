/**
 * Sending email from a linked mailbox. An Admin links it once, on Admin > Connections. 4DX is then given a
 * token that can send as that mailbox and nothing else.
 *
 * Outlook is the company's own. Gmail is for until Outlook is ready. There's one mailbox at a time, so
 * linking Outlook takes over from Gmail, and nothing else in 4DX has to change.
 */
import crypto from "crypto";
import type { MailboxKind } from "../src/generated/prisma/client";
import { db } from "./db";
import { gmail } from "./gmail";
import { outlook } from "./outlook";
import { seal, sha256, unseal } from "./seal";

type Email = { to: string; subject: string; html: string };

/** What differs between one mail service and another. */
export type MailProvider = {
  name: string;
  /** Null until its settings are in place. */
  app: () => { clientId: string; clientSecret: string } | null;
  scope: string;
  /** The part of the scope a person can say no to while saying yes to the rest. */
  mustAllow?: string;
  loginUrl: () => string;
  loginExtras: Record<string, string>;
  tokenUrl: () => string;
  whoUrl: string;
  emailOf: (me: Record<string, string | null | undefined>) => string | null | undefined;
  letter: (email: Email & { from: string }) => { url: string; body: unknown };
  /** A "no" that goes away by itself. */
  passes?: (status: number, answer: string) => boolean;
};

export const PROVIDERS: Record<MailboxKind, MailProvider> = { OUTLOOK: outlook, GMAIL: gmail };
const TIMEOUT_MS = 15_000;

export const mailPath = (kind: MailboxKind) => `/api/${kind.toLowerCase()}`;
export const cameBackTo = (kind: MailboxKind, site: string) => `${site}${mailPath(kind)}/callback`;

/** Where the Admin is sent to say yes, and what the browser must hand back afterwards. */
export function startLink(kind: MailboxKind, site: string) {
  const from = PROVIDERS[kind];
  const app = from.app();
  if (!app) return null;
  const state = crypto.randomBytes(24).toString("base64url");
  const verifier = crypto.randomBytes(48).toString("base64url");
  const params = new URLSearchParams({
    client_id: app.clientId,
    response_type: "code",
    redirect_uri: cameBackTo(kind, site),
    scope: from.scope,
    state,
    code_challenge: crypto.createHash("sha256").update(verifier).digest("base64url"),
    code_challenge_method: "S256",
    ...from.loginExtras,
  });
  return { url: `${from.loginUrl()}?${params}`, state, verifier };
}

type Tokens = { access_token: string; refresh_token?: string; expires_in: number; scope?: string };

/** They said no for good: asking again won't help until someone links it again. */
class NeedsLinking extends Error {}

async function askForTokens(from: MailProvider, grant: Record<string, string>): Promise<Tokens> {
  const app = from.app();
  if (!app) throw new NeedsLinking(`The settings for ${from.name} are missing`);
  const res = await fetch(from.tokenUrl(), {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: app.clientId, client_secret: app.clientSecret, scope: from.scope, ...grant }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  const body = await res.json().catch(() => ({}));
  if (res.ok) return body;
  const code = String(body.error ?? res.status);
  if (["invalid_grant", "interaction_required", "consent_required", "invalid_client", "unauthorized_client"].includes(code)) throw new NeedsLinking(code);
  throw new Error(`${from.name} answered ${code}`);
}

const passes = new Map<string, { token: string; until: number; from: string }>();

/** They were asked to let 4DX send, and left that box empty. */
export class NotAllowed extends Error {}

/** Finishes the linking that startLink began. A company has one mailbox, so this takes the place of the last one. */
export async function finishLink(kind: MailboxKind, { orgId, code, verifier, site }: { orgId: string; code: string; verifier: string; site: string }) {
  const from = PROVIDERS[kind];
  const tokens = await askForTokens(from, { grant_type: "authorization_code", code, code_verifier: verifier, redirect_uri: cameBackTo(kind, site) });
  if (from.mustAllow && !tokens.scope?.split(" ").includes(from.mustAllow)) throw new NotAllowed("Sending wasn't allowed");
  if (!tokens.refresh_token) throw new Error(`${from.name} gave no lasting permission`);
  const res = await fetch(from.whoUrl, { headers: { Authorization: `Bearer ${tokens.access_token}` }, signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!res.ok) throw new Error(`Reading the mailbox failed: ${res.status}`);
  const email = String(from.emailOf(await res.json()) || "").toLowerCase();
  if (!email) throw new Error("That account has no mailbox");
  const data = { kind, email, token: seal(tokens.refresh_token), linkedAt: new Date(), lastSentAt: null, problem: null };
  await db.mailbox.upsert({ where: { orgId }, create: { orgId, ...data }, update: data });
  return email;
}

async function passFor(box: { id: string; kind: MailboxKind; token: string }) {
  const from = sha256(box.token);
  const kept = passes.get(box.id);
  if (kept && kept.from === from && kept.until > Date.now()) return { pass: kept.token, token: box.token };
  const refresh = unseal(box.token);
  if (!refresh) throw new NeedsLinking("The saved permission can't be read any more");
  const tokens = await askForTokens(PROVIDERS[box.kind], { grant_type: "refresh_token", refresh_token: refresh });
  let saved = box.token;
  if (tokens.refresh_token && tokens.refresh_token !== refresh) {
    saved = seal(tokens.refresh_token);
    // Only over the one we used, so linking again in the meantime isn't undone.
    await db.mailbox.updateMany({ where: { id: box.id, token: box.token }, data: { token: saved } });
  }
  passes.set(box.id, { token: tokens.access_token, until: Date.now() + (tokens.expires_in - 120) * 1000, from: sha256(saved) });
  return { pass: tokens.access_token, token: saved };
}

const linkAgain = (name: string) => `${name} stopped letting 4DX in. Link it again.`;
const TRY_LATER = "The last email didn't go out.";

type Box = { id: string };

const queues = new Map<string, Promise<unknown>>();
/** One at a time from a mailbox: mail services turn away an app that sends many at once. */
export function sendFromMailbox(box: Box, email: { to: string; subject: string; html: string }) {
  const turn = (queues.get(box.id) ?? Promise.resolve()).catch(() => {}).then(() => sendNow(box.id, email));
  queues.set(box.id, turn);
  return turn;
}

async function sendNow(id: string, { to, subject, html }: { to: string; subject: string; html: string }) {
  // Read again: the permission may be newer, or the mailbox another one, since this began to wait.
  const box = await db.mailbox.findUnique({ where: { id }, select: { id: true, kind: true, email: true, token: true } }).catch(() => null);
  if (!box) return false;
  const from = PROVIDERS[box.kind];
  let used = box.token;
  try {
    const pass = async () => {
      const got = await passFor(box);
      used = box.token = got.token;
      return got.pass;
    };
    const letter = from.letter({ from: box.email, to, subject, html });
    const send = async () =>
      fetch(letter.url, {
        method: "POST",
        headers: { Authorization: `Bearer ${await pass()}`, "Content-Type": "application/json" },
        body: JSON.stringify(letter.body),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    let res = await send();
    if (res.status === 401) {
      passes.delete(box.id);
      res = await send();
    } else if (res.status === 429 || res.status === 503) {
      const wait = Math.min(Number(res.headers.get("retry-after")) || 2, 20);
      await new Promise((r) => setTimeout(r, wait * 1000));
      res = await send();
    }
    if (!res.ok) {
      const answer = await res.text().catch(() => "");
      const said = `${from.name} answered ${res.status}`;
      if ((res.status === 401 || res.status === 403) && !from.passes?.(res.status, answer)) throw new NeedsLinking(said);
      throw new Error(said);
    }
    await db.mailbox.updateMany({ where: { id: box.id, token: used }, data: { lastSentAt: new Date(), problem: null } });
    return true;
  } catch (error) {
    console.error("[mailbox] email not sent:", error instanceof Error ? error.message : error);
    // Not over a link that was made again while this was on its way.
    await db.mailbox.updateMany({ where: { id: box.id, token: used }, data: { problem: error instanceof NeedsLinking ? linkAgain(from.name) : TRY_LATER } });
    return false;
  }
}
