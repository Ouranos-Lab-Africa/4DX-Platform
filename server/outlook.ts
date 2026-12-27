/**
 * Sending email from an Outlook mailbox. An Admin links it once, on Admin >
 * Connections; Microsoft then gives 4DX a token that can send as that mailbox
 * and nothing else. The one Microsoft app also runs "Sign in with Outlook".
 */
import crypto from "crypto";
import { db } from "./db";
import { seal, sha256, unseal } from "./seal";

// Only tests change these.
const LOGIN = process.env.MICROSOFT_LOGIN_URL || "https://login.microsoftonline.com";
const GRAPH = process.env.MICROSOFT_GRAPH_URL || "https://graph.microsoft.com/v1.0";
const SCOPES = "offline_access User.Read Mail.Send";
const TIMEOUT_MS = 15_000;

export function microsoftApp() {
  const clientId = process.env.MICROSOFT_CLIENT_ID || process.env.AZURE_AD_CLIENT_ID;
  const clientSecret = process.env.MICROSOFT_CLIENT_SECRET || process.env.AZURE_AD_CLIENT_SECRET;
  const tenantId = process.env.MICROSOFT_TENANT_ID || process.env.AZURE_AD_TENANT_ID;
  return clientId && clientSecret && tenantId ? { clientId, clientSecret, tenantId } : null;
}

export const outlookCallback = (site: string) => `${site}/api/outlook/callback`;

/** Where the Admin is sent to say yes, and what the browser must hand back afterwards. */
export function startLink(site: string) {
  const app = microsoftApp();
  if (!app) return null;
  const state = crypto.randomBytes(24).toString("base64url");
  const verifier = crypto.randomBytes(48).toString("base64url");
  const params = new URLSearchParams({
    client_id: app.clientId,
    response_type: "code",
    response_mode: "query",
    redirect_uri: outlookCallback(site),
    scope: SCOPES,
    state,
    code_challenge: crypto.createHash("sha256").update(verifier).digest("base64url"),
    code_challenge_method: "S256",
    prompt: "select_account",
  });
  return { url: `${LOGIN}/${app.tenantId}/oauth2/v2.0/authorize?${params}`, state, verifier };
}

type Tokens = { access_token: string; refresh_token?: string; expires_in: number };

/** Microsoft said no for good: asking again won't help until someone links it again. */
class NeedsLinking extends Error {}

async function askForTokens(grant: Record<string, string>): Promise<Tokens> {
  const app = microsoftApp();
  if (!app) throw new NeedsLinking("The Microsoft settings are missing");
  const res = await fetch(`${LOGIN}/${app.tenantId}/oauth2/v2.0/token`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: app.clientId, client_secret: app.clientSecret, scope: SCOPES, ...grant }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  const body = await res.json().catch(() => ({}));
  if (res.ok) return body;
  const code = String(body.error ?? res.status);
  if (["invalid_grant", "interaction_required", "consent_required", "invalid_client", "unauthorized_client"].includes(code)) throw new NeedsLinking(code);
  throw new Error(`Microsoft answered ${code}`);
}

const passes = new Map<string, { token: string; until: number; from: string }>();

/** Finishes the linking that startLink began. */
export async function finishLink({ orgId, code, verifier, site }: { orgId: string; code: string; verifier: string; site: string }) {
  const tokens = await askForTokens({ grant_type: "authorization_code", code, code_verifier: verifier, redirect_uri: outlookCallback(site) });
  if (!tokens.refresh_token) throw new Error("Microsoft gave no lasting permission");
  const res = await fetch(`${GRAPH}/me?$select=mail,userPrincipalName`, { headers: { Authorization: `Bearer ${tokens.access_token}` }, signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!res.ok) throw new Error(`Reading the mailbox failed: ${res.status}`);
  const me = await res.json();
  const email = String(me.mail || me.userPrincipalName || "").toLowerCase();
  if (!email) throw new Error("That account has no mailbox");
  const data = { email, token: seal(tokens.refresh_token), linkedAt: new Date(), problem: null };
  await db.mailbox.upsert({ where: { orgId }, create: { orgId, ...data }, update: data });
  return email;
}

async function passFor(box: { id: string; token: string }) {
  const from = sha256(box.token);
  const kept = passes.get(box.id);
  if (kept && kept.from === from && kept.until > Date.now()) return { pass: kept.token, token: box.token };
  const refresh = unseal(box.token);
  if (!refresh) throw new NeedsLinking("The saved permission can't be read any more");
  const tokens = await askForTokens({ grant_type: "refresh_token", refresh_token: refresh });
  let saved = box.token;
  if (tokens.refresh_token && tokens.refresh_token !== refresh) {
    saved = seal(tokens.refresh_token);
    // Only over the one we used, so linking again in the meantime isn't undone.
    await db.mailbox.updateMany({ where: { id: box.id, token: box.token }, data: { token: saved } });
  }
  passes.set(box.id, { token: tokens.access_token, until: Date.now() + (tokens.expires_in - 120) * 1000, from: sha256(saved) });
  return { pass: tokens.access_token, token: saved };
}

export const LINK_AGAIN = "Outlook stopped letting 4DX in. Link it again.";
const TRY_LATER = "The last email didn't go out.";

type Box = { id: string };

const queues = new Map<string, Promise<unknown>>();
/** One at a time from a mailbox: Outlook turns away an app that sends many at once. */
export function sendFromOutlook(box: Box, email: { to: string; subject: string; html: string }) {
  const turn = (queues.get(box.id) ?? Promise.resolve()).catch(() => {}).then(() => sendNow(box.id, email));
  queues.set(box.id, turn);
  return turn;
}

async function sendNow(id: string, { to, subject, html }: { to: string; subject: string; html: string }) {
  // Read again: Microsoft may have renewed the permission while this one waited.
  const box = await db.mailbox.findUnique({ where: { id }, select: { id: true, token: true } }).catch(() => null);
  if (!box) return false;
  let used = box.token;
  try {
    const pass = async () => {
      const got = await passFor(box);
      used = box.token = got.token;
      return got.pass;
    };
    const send = async () =>
      fetch(`${GRAPH}/me/sendMail`, {
        method: "POST",
        headers: { Authorization: `Bearer ${await pass()}`, "Content-Type": "application/json" },
        body: JSON.stringify({ message: { subject, body: { contentType: "HTML", content: html }, toRecipients: [{ emailAddress: { address: to } }] }, saveToSentItems: true }),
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
    if (res.status === 401 || res.status === 403) throw new NeedsLinking(`Outlook answered ${res.status}`);
    if (!res.ok) throw new Error(`Outlook answered ${res.status}`);
    await db.mailbox.updateMany({ where: { id: box.id }, data: { lastSentAt: new Date(), problem: null } });
    return true;
  } catch (error) {
    console.error("[outlook] email not sent:", error instanceof Error ? error.message : error);
    // Not over a link that was made again while this was on its way.
    await db.mailbox.updateMany({ where: { id: box.id, token: used }, data: { problem: error instanceof NeedsLinking ? LINK_AGAIN : TRY_LATER } });
    return false;
  }
}
