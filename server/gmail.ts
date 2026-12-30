import type { MailProvider } from "./mailbox";

// Only tests change these.
const LOGIN = process.env.GOOGLE_LOGIN_URL || "https://accounts.google.com/o/oauth2/v2/auth";
const TOKEN = process.env.GOOGLE_TOKEN_URL || "https://oauth2.googleapis.com/token";
const WHO = process.env.GOOGLE_WHO_URL || "https://openidconnect.googleapis.com/v1/userinfo";
const SEND = process.env.GOOGLE_SEND_URL || "https://gmail.googleapis.com/gmail/v1/users/me/messages/send";
const MAY_SEND = "https://www.googleapis.com/auth/gmail.send";

function googleApp() {
  const clientId = process.env.GOOGLE_CLIENT_ID;
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET;
  return clientId && clientSecret ? { clientId, clientSecret } : null;
}

/** Email headers carry plain letters only, in short pieces, so anything else is wrapped up. */
function header(text: string) {
  const pieces: string[] = [];
  let piece = "";
  for (const letter of text) {
    if (Buffer.byteLength(piece + letter) > 39) {
      pieces.push(piece);
      piece = "";
    }
    piece += letter;
  }
  return [...pieces, piece].map((p) => `=?UTF-8?B?${Buffer.from(p).toString("base64")}?=`).join("\r\n ");
}
const address = (email: string) => email.replace(/[\s<>,;"]/g, "");

export function gmailLetter({ from, to, subject, html }: { from: string; to: string; subject: string; html: string }) {
  return [
    `From: 4DX <${address(from)}>`,
    `To: <${address(to)}>`,
    `Subject: ${header(subject)}`,
    "MIME-Version: 1.0",
    "Content-Type: text/html; charset=UTF-8",
    "Content-Transfer-Encoding: base64",
    "",
    Buffer.from(html).toString("base64").replace(/.{76}/g, "$&\r\n"),
  ].join("\r\n");
}

/**
 * A Gmail mailbox, for until the company's Outlook is ready. It goes over the web, because Render's free
 * plan blocks the usual email ports (SMTP).
 */
export const gmail: MailProvider = {
  name: "Gmail",
  app: googleApp,
  scope: `openid email ${MAY_SEND}`,
  mustAllow: MAY_SEND,
  loginUrl: () => LOGIN,
  // Google gives a lasting permission only when it's asked for like this.
  loginExtras: { access_type: "offline", prompt: "consent select_account" },
  tokenUrl: () => TOKEN,
  whoUrl: WHO,
  emailOf: (me) => me.email,
  letter: (email) => ({ url: SEND, body: { raw: Buffer.from(gmailLetter(email)).toString("base64url") } }),
  /** Google also says 403 when too much was sent. That passes by itself. */
  passes: (status, answer) => status === 403 && /rateLimitExceeded|userRateLimitExceeded|dailyLimitExceeded|quotaExceeded/i.test(answer),
};
